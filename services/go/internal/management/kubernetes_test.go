package management

import (
	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"testing"
)

func TestAcceptedPatchIsNotCompletedRollout(t *testing.T) {
	replicas := int32(1)
	d := &appsv1.Deployment{ObjectMeta: metav1.ObjectMeta{Generation: 2}, Spec: appsv1.DeploymentSpec{Replicas: &replicas, Template: corev1.PodTemplateSpec{Spec: corev1.PodSpec{Containers: []corev1.Container{{Image: "nginx:1.27-alpine"}}}}}}
	change := DeploymentChange{"nginx:1.27-alpine", 1}
	if rolloutMatches(d, change, 2) {
		t.Fatal("accepted intent treated as ready")
	}
	d.Status = appsv1.DeploymentStatus{ObservedGeneration: 2, UpdatedReplicas: 1, AvailableReplicas: 1, Replicas: 1}
	if !rolloutMatches(d, change, 2) {
		t.Fatal("ready rollout rejected")
	}
	d.Status.ObservedGeneration = 1
	if rolloutMatches(d, change, 2) {
		t.Fatal("stale observed generation accepted")
	}
}
