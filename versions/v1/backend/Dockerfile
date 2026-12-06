# Playwright's image already contains Chromium v1.48; the pip package MUST match it (see requirements.txt)
FROM mcr.microsoft.com/playwright/python:v1.48.0-jammy

ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    BROWSER_CHANNEL=bundled DATA_DIR=/data HOST=0.0.0.0 PORT=8765 TRUST_PROXY=1

RUN apt-get update && apt-get install -y --no-install-recommends python3-pip \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip3 install --no-cache-dir -r requirements.txt

COPY categories.py report.py job_agent.py server.py ./
RUN mkdir -p /data
VOLUME /data
EXPOSE 8765
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD python3 -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8765/healthz',timeout=2)"
CMD ["python3", "server.py"]
