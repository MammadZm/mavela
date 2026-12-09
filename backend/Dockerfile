FROM python:3.12-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# Configure Debian repositories to use Liara mirrors
RUN cat > /etc/apt/sources.list.d/debian.sources <<'APT'
Types: deb
URIs: http://linux-mirror.liara.ir/repository/debian/
Suites: trixie trixie-updates
Components: main
Signed-By: /usr/share/keyrings/debian-archive-keyring.pgp

Types: deb
URIs: http://linux-mirror.liara.ir/repository/debian-security/
Suites: trixie-security
Components: main
Signed-By: /usr/share/keyrings/debian-archive-keyring.pgp
APT

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
       gcc libpq-dev curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .

# Install Python packages through Liara PyPI mirror
RUN pip install --no-cache-dir \
    --index-url https://package-mirror.liara.ir/repository/pypi/simple \
    -r requirements.txt

COPY . .

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]
