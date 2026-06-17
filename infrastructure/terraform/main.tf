terraform {
  required_version = ">= 1.7.0"
  required_providers {
    kubernetes = { source = "hashicorp/kubernetes", version = "~> 2.36" }
  }
}
provider "kubernetes" {
  config_path    = var.kubeconfig_path
  config_context = "kind-nexusgrid"
}
variable "kubeconfig_path" {
  type    = string
  default = "~/.kube/config"
}
resource "kubernetes_namespace_v1" "workloads" {
  metadata { name = "nexusgrid-workloads" }
}
resource "kubernetes_namespace_v1" "system" {
  metadata { name = "nexusgrid-system" }
}
resource "kubernetes_service_account_v1" "management" {
  metadata {
    name      = "nexusgrid-management"
    namespace = kubernetes_namespace_v1.system.metadata[0].name
  }
}
resource "kubernetes_role_v1" "management" {
  metadata {
    name      = "nexusgrid-management"
    namespace = kubernetes_namespace_v1.workloads.metadata[0].name
  }
  rule {
    api_groups     = ["apps"]
    resources      = ["deployments"]
    resource_names = [for i in range(1, 21) : format("ng-node%02d", i)]
    verbs          = ["get", "update"]
  }
}
resource "kubernetes_role_binding_v1" "management" {
  metadata {
    name      = "nexusgrid-management"
    namespace = kubernetes_namespace_v1.workloads.metadata[0].name
  }
  role_ref {
    api_group = "rbac.authorization.k8s.io"
    kind      = "Role"
    name      = kubernetes_role_v1.management.metadata[0].name
  }
  subject {
    kind      = "ServiceAccount"
    name      = kubernetes_service_account_v1.management.metadata[0].name
    namespace = kubernetes_namespace_v1.system.metadata[0].name
  }
}
resource "kubernetes_resource_quota_v1" "workloads" {
  metadata {
    name      = "nexusgrid-budget"
    namespace = kubernetes_namespace_v1.workloads.metadata[0].name
  }
  spec {
    hard = { "requests.cpu" = "2", "requests.memory" = "2Gi", "limits.cpu" = "4", "limits.memory" = "4Gi", pods = "65" }
  }
}
