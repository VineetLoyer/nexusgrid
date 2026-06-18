import { writeFileSync, mkdirSync } from 'node:fs';
const items = Array.from({ length: 20 }, (_, i) => {
  const name = `ng-node${String(i + 1).padStart(2, '0')}`;
  return {
    apiVersion: 'apps/v1',
    kind: 'Deployment',
    metadata: {
      name,
      namespace: 'nexusgrid-workloads',
      labels: { 'app.kubernetes.io/part-of': 'nexusgrid' },
    },
    spec: {
      replicas: 1,
      progressDeadlineSeconds: 120,
      selector: { matchLabels: { app: name } },
      template: {
        metadata: { labels: { app: name } },
        spec: {
          containers: [
            {
              name: 'workload',
              image: 'nginx:1.27-alpine',
              ports: [{ containerPort: 80 }],
              resources: {
                requests: { cpu: '10m', memory: '16Mi' },
                limits: { cpu: '100m', memory: '64Mi' },
              },
              readinessProbe: {
                httpGet: { path: '/', port: 80 },
                initialDelaySeconds: 2,
                periodSeconds: 3,
              },
              securityContext: {
                allowPrivilegeEscalation: false,
                capabilities: {
                  drop: ['ALL'],
                  add: ['NET_BIND_SERVICE', 'CHOWN', 'SETUID', 'SETGID'],
                },
              },
            },
          ],
        },
      },
    },
  };
});
mkdirSync('.local', { recursive: true });
writeFileSync(
  '.local/workloads.json',
  JSON.stringify({ apiVersion: 'v1', kind: 'List', items }, null, 2),
);
console.log('Wrote .local/workloads.json (20 mapped Deployments)');
