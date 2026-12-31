FROM node:24-alpine AS assets
WORKDIR /build
COPY package*.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY src src/
RUN node --check src/jobs.js && node --check src/themes.js && node --check src/statistics.js && node --check src/import.js && node --check src/tour-review.js && node --check src/backups.js && node --check src/app.js && node --check src/rules.js && node --check src/abroad.js && node --check src/travel.js && node --check src/declaration.js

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
COPY server.py backups.py medvind.py report.py LICENSE ./
COPY templates/login.html templates/
COPY static/icon.svg static/workflow.png static/
COPY --from=ui /build/dist/index.html dist/
ENV WF_BIND=0.0.0.0 WF_LAN=1 PYTHONDONTWRITEBYTECODE=1
USER 1000:1000
EXPOSE 8717
CMD ["python", "server.py"]
