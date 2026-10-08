#!/bin/sh

set -eu

environment="${1:-${ENV_NAME:-}}"

case "$environment" in
  local|test|uat|prod) ;;
  *)
    echo "Invalid environment. Usage: ./deploy/start.sh [local|test|uat|prod]"
    exit 1
    ;;
esac

cd "${APP_ROOT:-/home/services/project}"

default_environment_file="$environment"
[ "$environment" = "local" ] && default_environment_file="local-full"
default_env_file="deploy/env/${default_environment_file}.env"
if [ -f "$default_env_file" ]; then
  set -a
  . "$default_env_file"
  set +a
fi

env_file=""
if [ -f ".run/agent.env" ]; then
  env_file="./.run/agent.env"
elif [ -f ".agent.env" ]; then
  env_file="./.agent.env"
fi

if [ -n "$env_file" ]; then
  set -a
  . "$env_file"
  set +a
fi

SERVER_PORT=19950
LANG=C.UTF-8
LC_ALL=C.UTF-8
K8S_LANGUAGE=nodejs
NACOS_ENABLED="${NACOS_ENABLED:-false}"
NACOS_SERVICE_NAME="customer-support-agent-gateway"
NACOS_USERNAME="${NACOS_USERNAME:-${SPRING_CLOUD_NACOS_USERNAME:-}}"
NACOS_USERNAME="${NACOS_USERNAME:-${SPRING_CLOUD_NACOS_DISCOVERY_USERNAME:-}}"
NACOS_USERNAME="${NACOS_USERNAME:-${SPRING_CLOUD_NACOS_CONFIG_USERNAME:-}}"
NACOS_PASSWORD="${NACOS_PASSWORD:-${SPRING_CLOUD_NACOS_PASSWORD:-}}"
NACOS_PASSWORD="${NACOS_PASSWORD:-${SPRING_CLOUD_NACOS_DISCOVERY_PASSWORD:-}}"
NACOS_PASSWORD="${NACOS_PASSWORD:-${SPRING_CLOUD_NACOS_CONFIG_PASSWORD:-}}"

case "$environment" in
  local)
    PROFILE="local-full"
    DEFAULT_NACOS_ADDR=""
    DEFAULT_NACOS_SSL=false
    DEFAULT_NACOS_DISCOVERY_NAMESPACE="local"
    DEFAULT_NACOS_CONFIG_NAMESPACE="local"
    DEFAULT_DYNAMODB_RUNTIME_TABLE=""
    RUNTIME_NODE_ENV="development"
    ;;
  test)
    PROFILE="test"
    DEFAULT_NACOS_ADDR=""
    DEFAULT_NACOS_SSL=false
    DEFAULT_NACOS_DISCOVERY_NAMESPACE="test"
    DEFAULT_NACOS_CONFIG_NAMESPACE="test"
    DEFAULT_DYNAMODB_RUNTIME_TABLE=""
    RUNTIME_NODE_ENV="production"
    ;;
  uat)
    PROFILE="uat"
    DEFAULT_NACOS_ADDR=""
    DEFAULT_NACOS_SSL=false
    DEFAULT_NACOS_DISCOVERY_NAMESPACE="uat"
    DEFAULT_NACOS_CONFIG_NAMESPACE="uat"
    DEFAULT_DYNAMODB_RUNTIME_TABLE=""
    RUNTIME_NODE_ENV="production"
    ;;
  prod)
    PROFILE="prod"
    DEFAULT_NACOS_ADDR=""
    DEFAULT_NACOS_SSL=false
    DEFAULT_NACOS_DISCOVERY_NAMESPACE="public"
    DEFAULT_NACOS_CONFIG_NAMESPACE="prod"
    DEFAULT_DYNAMODB_RUNTIME_TABLE=""
    RUNTIME_NODE_ENV="production"
    ;;
esac

detect_runtime_ip() {
  command -v hostname >/dev/null 2>&1 || return 1
  for ip in $(hostname -i 2>/dev/null || true); do
    case "$ip" in
      ""|127.*|0.0.0.0|::1|*:*) ;;
      *)
        printf '%s' "$ip"
        return 0
        ;;
    esac
  done
  return 1
}

NACOS_ADDR_SOURCE=env
NACOS_ADDR="${NACOS_ADDR:-}"
NACOS_ADDR="${NACOS_ADDR:-${NACOS_SERVER_ADDR:-}}"
NACOS_ADDR="${NACOS_ADDR:-${NACOS_BASE_URL:-}}"
NACOS_ADDR="${NACOS_ADDR:-${SPRING_CLOUD_NACOS_SERVER_ADDR:-}}"
NACOS_ADDR="${NACOS_ADDR:-${SPRING_CLOUD_NACOS_DISCOVERY_SERVER_ADDR:-}}"
NACOS_ADDR="${NACOS_ADDR:-${SPRING_CLOUD_NACOS_CONFIG_SERVER_ADDR:-}}"
if [ -z "$NACOS_ADDR" ]; then
  NACOS_ADDR="$DEFAULT_NACOS_ADDR"
  NACOS_ADDR_SOURCE=default
fi
NACOS_SSL="${NACOS_SSL:-${SPRING_CLOUD_NACOS_SSL:-}}"
NACOS_SSL="${NACOS_SSL:-${SPRING_CLOUD_NACOS_DISCOVERY_SSL:-}}"
NACOS_SSL="${NACOS_SSL:-${SPRING_CLOUD_NACOS_CONFIG_SSL:-}}"
if [ -z "$NACOS_SSL" ] && [ "$NACOS_ADDR_SOURCE" = "default" ]; then
  NACOS_SSL="$DEFAULT_NACOS_SSL"
fi
NACOS_DISCOVERY_GROUP="${NACOS_DISCOVERY_GROUP:-${NACOS_GROUP:-}}"
NACOS_DISCOVERY_GROUP="${NACOS_DISCOVERY_GROUP:-${SPRING_CLOUD_NACOS_DISCOVERY_GROUP:-}}"
NACOS_DISCOVERY_GROUP="${NACOS_DISCOVERY_GROUP:-DEFAULT_GROUP}"
NACOS_CONFIG_GROUP="${NACOS_CONFIG_GROUP:-${SPRING_CLOUD_NACOS_CONFIG_GROUP:-}}"
NACOS_CONFIG_GROUP="${NACOS_CONFIG_GROUP:-DEFAULT_GROUP}"
NACOS_DISCOVERY_NAMESPACE="${NACOS_DISCOVERY_NAMESPACE:-${NACOS_NAMESPACE:-}}"
NACOS_DISCOVERY_NAMESPACE="${NACOS_DISCOVERY_NAMESPACE:-${SPRING_CLOUD_NACOS_DISCOVERY_NAMESPACE:-}}"
NACOS_DISCOVERY_NAMESPACE="${NACOS_DISCOVERY_NAMESPACE:-$DEFAULT_NACOS_DISCOVERY_NAMESPACE}"
NACOS_CONFIG_NAMESPACE="${NACOS_CONFIG_NAMESPACE:-${SPRING_CLOUD_NACOS_CONFIG_NAMESPACE:-}}"
NACOS_CONFIG_NAMESPACE="${NACOS_CONFIG_NAMESPACE:-$DEFAULT_NACOS_CONFIG_NAMESPACE}"
DYNAMODB_RUNTIME_TABLE="${DYNAMODB_RUNTIME_TABLE:-$DEFAULT_DYNAMODB_RUNTIME_TABLE}"
DYNAMODB_RETENTION_DAYS="${DYNAMODB_RETENTION_DAYS:-}"
RUNTIME_STORE_PROVIDER="$(printf '%s' "${ASSISTANT_RUNTIME_STORE:-}" | tr '[:upper:]' '[:lower:]' | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"
if [ -z "$RUNTIME_STORE_PROVIDER" ]; then
  LOCAL_DEMO_SETTING="$(printf '%s' "${AGENT_LOCAL_DEMO_ENABLED:-}" | tr '[:upper:]' '[:lower:]' | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"
  case "$LOCAL_DEMO_SETTING" in
    1|true|yes|on)
      RUNTIME_STORE_PROVIDER=memory
      ;;
    *)
      if [ -n "$DYNAMODB_RUNTIME_TABLE" ]; then
        RUNTIME_STORE_PROVIDER=dynamodb
      else
        RUNTIME_STORE_PROVIDER=memory
      fi
      ;;
  esac
fi
if [ "$RUNTIME_STORE_PROVIDER" = "dynamodb" ]; then
  case "$DYNAMODB_RETENTION_DAYS" in
    ''|*[!0-9]*|??????*)
      echo "DynamoDB runtime requires an explicit positive DYNAMODB_RETENTION_DAYS (1-36500)." >&2
      exit 1
      ;;
  esac
  if [ "$DYNAMODB_RETENTION_DAYS" -lt 1 ] || [ "$DYNAMODB_RETENTION_DAYS" -gt 36500 ]; then
    echo "DYNAMODB_RETENTION_DAYS must be between 1 and 36500." >&2
    exit 1
  fi
fi

case "$NACOS_ENABLED" in
  auto|AUTO)
    if [ -n "${K8S_SERVICE:-}" ]; then
      NACOS_ENABLED=true
    else
      NACOS_ENABLED=false
    fi
    ;;
esac

NACOS_IP="${NACOS_IP:-${POD_IP:-}}"
if [ -z "$NACOS_IP" ] && [ -n "${K8S_SERVICE:-}" ] && [ "$NACOS_ENABLED" != "false" ]; then
  NACOS_IP="$(detect_runtime_ip || true)"
fi

case "$NACOS_ENABLED" in
  1|true|TRUE|yes|YES|on|ON)
    [ -n "$NACOS_ADDR" ] || {
      echo "Nacos is enabled but NACOS_SERVER_ADDR/NACOS_BASE_URL is missing." >&2
      exit 1
    }
    [ -n "$NACOS_DISCOVERY_NAMESPACE" ] || {
      echo "Nacos is enabled but NACOS_NAMESPACE is missing." >&2
      exit 1
    }
    [ -n "${NACOS_IP:-${POD_IP:-}}" ] || {
      echo "Nacos is enabled but NACOS_IP/POD_IP is missing." >&2
      exit 1
    }
    if { [ -n "$NACOS_USERNAME" ] && [ -z "$NACOS_PASSWORD" ]; } || { [ -z "$NACOS_USERNAME" ] && [ -n "$NACOS_PASSWORD" ]; }; then
      echo "Nacos is enabled but NACOS_USERNAME/NACOS_PASSWORD is incomplete." >&2
      exit 1
    fi
    ;;
esac

export PORT=19950
export ENV_NAME="$environment"
export NODE_ENV="${NODE_ENV:-$RUNTIME_NODE_ENV}"
export LANG
export LC_ALL
export PROFILE
export K8S_LANGUAGE
export AGENT_MODEL_PROVIDER="${AGENT_MODEL_PROVIDER:-auto}"
export AGENT_LOCAL_DEMO_ENABLED="${AGENT_LOCAL_DEMO_ENABLED:-false}"
export LLM_API_KEY="${LLM_API_KEY:-${OPENAI_API_KEY:-${CODEX_API_KEY:-}}}"
export LLM_BASE_URL="${LLM_BASE_URL:-}"
export LLM_API_STYLE="${LLM_API_STYLE:-responses}"
export LLM_MODEL="${LLM_MODEL:-gpt-5.6-terra}"
export LLM_MAX_OUTPUT_TOKENS="${LLM_MAX_OUTPUT_TOKENS:-700}"
export ASSISTANT_KNOWLEDGE_ENABLED="${ASSISTANT_KNOWLEDGE_ENABLED:-true}"
export ASSISTANT_KNOWLEDGE_MODE="${ASSISTANT_KNOWLEDGE_MODE:-retrieval}"
export DYNAMODB_RUNTIME_TABLE
export DYNAMODB_RETENTION_DAYS
export AGENT_SERVICE_NAME="customer-support-agent-gateway"
export AGENT_SERVICE_PORT=19950
export NACOS_ENABLED
export NACOS_SERVICE_NAME="customer-support-agent-gateway"
export NACOS_ADDR
export NACOS_DISCOVERY_GROUP
export NACOS_CONFIG_GROUP
export NACOS_DISCOVERY_NAMESPACE
export NACOS_CONFIG_NAMESPACE
export NACOS_USERNAME
export NACOS_PASSWORD
export NACOS_IP
export NACOS_SSL
export NACOS_SERVER_ADDR="${NACOS_SERVER_ADDR:-$NACOS_ADDR}"
export NACOS_NAMESPACE="$NACOS_DISCOVERY_NAMESPACE"
export NACOS_GROUP="$NACOS_DISCOVERY_GROUP"
export NACOS_CLUSTER="${NACOS_CLUSTER:-DEFAULT}"
export NACOS_PORT=19950
export NACOS_DEREGISTER_ON_SHUTDOWN="${NACOS_DEREGISTER_ON_SHUTDOWN:-true}"

exec node services/gateway/src/server.mjs
