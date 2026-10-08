FROM node:24.21.0-alpine3.23@sha256:9ec4a2e289874ed0d722e1772ec2de45d2801541db8612f3638b26f128c69ac2

ENV NODE_ENV=production \
    PORT=19950 \
    APP_ROOT=/workspace \
    WORKSPACE_ROOT=/workspace \
    AGENT_PACKAGE_ROOT=/workspace

WORKDIR /workspace

COPY code-clone/package*.json ./
COPY code-clone/services/gateway/package.json services/gateway/package.json
RUN npm ci --omit=dev --ignore-scripts

COPY code-clone/services/gateway/src services/gateway/src
COPY code-clone/knowledge knowledge
COPY code-clone/config config
COPY code-clone/docs/api/openapi.json docs/api/openapi.json
COPY code-clone/scripts/backfill-dynamodb-retention.mjs scripts/backfill-dynamodb-retention.mjs
COPY code-clone/deploy/start.sh deploy/start.sh
COPY code-clone/deploy/env deploy/env

RUN cd / \
    && mkdir -p home/services \
    && chmod 0755 /workspace/deploy/start.sh \
    && ln -s /workspace/deploy/start.sh home/services/start.sh

USER node
EXPOSE 19950

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || '19950') + '/readyz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["sh", "/workspace/deploy/start.sh"]
