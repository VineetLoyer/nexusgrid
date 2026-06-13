package management

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	appsv1 "k8s.io/api/apps/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
	"k8s.io/client-go/tools/clientcmd"
	"time"
)

func NewID() string {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	b[6] = (b[6] & 15) | 64
	b[8] = (b[8] & 63) | 128
	h := hex.EncodeToString(b)
	return h[:8] + "-" + h[8:12] + "-" + h[12:16] + "-" + h[16:20] + "-" + h[20:]
}

type Kubernetes struct {
	Client kubernetes.Interface
	Store  *Store
}
type DeploymentChange struct {
	Image    string `json:"image"`
	Replicas int32  `json:"replicas"`
}

func NewKubernetes(store *Store, kubeconfig string) (*Kubernetes, error) {
	var config *rest.Config
	var err error
	if kubeconfig != "" {
		config, err = clientcmd.BuildConfigFromFlags("", kubeconfig)
	} else {
		config, err = rest.InClusterConfig()
	}
	if err != nil {
		return nil, err
	}
	config.Timeout = 5 * time.Second
	client, err := kubernetes.NewForConfig(config)
	return &Kubernetes{client, store}, err
}
func (k *Kubernetes) Observe(ctx context.Context, n Node) Workload {
	d, err := k.Client.AppsV1().Deployments(n.Namespace).Get(ctx, n.Deployment, metav1.GetOptions{})
	if err != nil {
		return Workload{Status: "UNKNOWN"}
	}
	image := ""
	if len(d.Spec.Template.Spec.Containers) > 0 {
		image = d.Spec.Template.Spec.Containers[0].Image
	}
	status := "PROGRESSING"
	if rolloutMatches(d, DeploymentChange{image, *d.Spec.Replicas}, d.Generation) {
		status = "READY"
	}
	return Workload{status, &image, d.Spec.Replicas}
}
func rolloutMatches(d *appsv1.Deployment, change DeploymentChange, generation int64) bool {
	if d.Status.ObservedGeneration < generation || d.Spec.Replicas == nil || *d.Spec.Replicas != change.Replicas || len(d.Spec.Template.Spec.Containers) == 0 || d.Spec.Template.Spec.Containers[0].Image != change.Image {
		return false
	}
	for _, c := range d.Status.Conditions {
		if c.Type == appsv1.DeploymentProgressing && c.Reason == "ProgressDeadlineExceeded" {
			return false
		}
	}
	return d.Status.UpdatedReplicas == change.Replicas && d.Status.AvailableReplicas == change.Replicas && d.Status.Replicas == change.Replicas
}
func (k *Kubernetes) Submit(ctx context.Context, n Node, key string, change DeploymentChange) (string, error) {
	if change.Replicas < 0 || change.Replicas > 3 || change.Image != "nginx:1.27-alpine" {
		return "", fmt.Errorf("only approved image nginx:1.27-alpine and 0–3 replicas are allowed")
	}
	body, _ := json.Marshal(change)
	intent := n.ID + ":" + string(body)
	var prior, fingerprint string
	if err := k.Store.Pool.QueryRow(ctx, `SELECT operation_id::text,fingerprint FROM operation_request WHERE request_key=$1`, key).Scan(&prior, &fingerprint); err == nil {
		if fingerprint != intent {
			return "", ErrConflict
		}
		return prior, nil
	}
	d, err := k.Client.AppsV1().Deployments(n.Namespace).Get(ctx, n.Deployment, metav1.GetOptions{})
	if err != nil {
		return "", err
	}
	if len(d.Spec.Template.Spec.Containers) != 1 {
		return "", fmt.Errorf("expected one approved container")
	}
	id := NewID()
	_, err = k.Store.Pool.Exec(ctx, `INSERT INTO operation_request(operation_id,node_id,request_key,fingerprint,kind,desired,status,target_uid,reason) VALUES($1,$2,$3,$4,'deployment',$5,'ACCEPTED',$6,'Intent recorded before dispatch')`, id, n.ID, key, intent, body, string(d.UID))
	if err != nil {
		return "", ErrConflict
	}
	d.Spec.Replicas = &change.Replicas
	d.Spec.Template.Spec.Containers[0].Image = change.Image
	if d.Annotations == nil {
		d.Annotations = map[string]string{}
	}
	d.Annotations["nexusgrid.io/operation"] = id
	// Update carries resourceVersion and UID; a stale write is rejected by Kubernetes.
	result, err := k.Client.AppsV1().Deployments(n.Namespace).Update(ctx, d, metav1.UpdateOptions{})
	if err != nil {
		_, _ = k.Store.Pool.Exec(context.WithoutCancel(ctx), `UPDATE operation_request SET status='UNKNOWN',reason='Dispatch outcome requires reconciliation',updated_at=now() WHERE operation_id=$1`, id)
		return id, nil
	}
	_, err = k.Store.Pool.Exec(ctx, `UPDATE operation_request SET status='PROGRESSING',target_generation=$2,reason='Awaiting observed rollout',updated_at=now() WHERE operation_id=$1`, id, result.Generation)
	return id, err
}
func (k *Kubernetes) Reconcile(ctx context.Context) error {
	ops, err := k.Store.Operations(ctx)
	if err != nil {
		return err
	}
	nodes, err := k.Store.Nodes(ctx)
	if err != nil {
		return err
	}
	byID := map[string]Node{}
	for _, n := range nodes {
		byID[n.ID] = n
	}
	for _, op := range ops {
		if op.Kind != "deployment" || (op.Status != "PROGRESSING" && op.Status != "UNKNOWN" && op.Status != "ACCEPTED") {
			continue
		}
		n := byID[op.NodeID]
		d, err := k.Client.AppsV1().Deployments(n.Namespace).Get(ctx, n.Deployment, metav1.GetOptions{})
		if err != nil {
			continue
		}
		status, reason := "PROGRESSING", "Awaiting observed rollout"
		var change DeploymentChange
		if err = json.Unmarshal(op.Desired, &change); err != nil {
			continue
		}
		generation := d.Generation
		if op.Generation != nil {
			generation = *op.Generation
		}
		if op.UID == nil || string(d.UID) != *op.UID {
			status = "FAILED"
			reason = "Deployment identity changed"
		} else if d.Annotations["nexusgrid.io/operation"] != op.ID {
			status = "UNKNOWN"
			reason = "Operation marker absent or superseded; inspect intent"
		} else if rolloutMatches(d, change, generation) {
			status = "SUCCEEDED"
			reason = "Target spec, observed generation and available replicas verified"
		} else {
			for _, condition := range d.Status.Conditions {
				if condition.Reason == "ProgressDeadlineExceeded" {
					status = "FAILED"
					reason = "Deployment progress deadline exceeded"
				}
			}
		}
		_, err = k.Store.Pool.Exec(ctx, `UPDATE operation_request SET status=$2,reason=$3,target_generation=COALESCE(target_generation,$4),updated_at=now() WHERE operation_id=$1`, op.ID, status, reason, generation)
		if err != nil {
			return err
		}
	}
	return nil
}
