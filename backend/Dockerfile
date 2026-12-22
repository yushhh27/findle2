# Build from the PROJECT ROOT (docker-compose.yml sets context: .) so the image also holds the full
# source tree: Admin > Downloads can then return the complete package on a self-hosted install.
# Secrets never enter the image: /.dockerignore excludes every .env file and test credentials.
# Settings come from docker-compose's env_file at run time.
FROM python:3.11-slim
WORKDIR /app/source/backend
COPY backend/requirements.prod.txt .
RUN pip install --no-cache-dir -r requirements.prod.txt
COPY . /app/source
EXPOSE 8001
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8001", "--proxy-headers", "--forwarded-allow-ips", "*"]
