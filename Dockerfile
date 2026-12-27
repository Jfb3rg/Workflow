FROM node:24-alpine AS assets
WORKDIR /build
COPY package*.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY src/app.js src/app.js
RUN node --check src/app.js

FROM python:3.13-slim AS ui
WORKDIR /build
COPY --from=assets /build/node_modules node_modules/
COPY assemble.py .
COPY src src/
RUN python assemble.py

FROM python:3.13-slim
LABEL org.opencontainers.image.source="https://github.com/Jfb3rg/Workflow" \
      org.opencontainers.image.licenses="MIT"
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && mkdir data && chown 1000:1000 data
COPY server.py medvind.py LICENSE ./
COPY templates/login.html templates/
COPY static/icon.svg static/workflow.png static/
COPY --from=ui /build/dist/index.html dist/
ENV WF_BIND=0.0.0.0 WF_LAN=1 PYTHONDONTWRITEBYTECODE=1
USER 1000:1000
EXPOSE 8717
CMD ["python", "server.py"]
