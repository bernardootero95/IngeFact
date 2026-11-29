FROM python:3.12-slim

WORKDIR /app

# Librerias de sistema que WeasyPrint necesita para renderizar PDF (la
# representacion grafica de facturas enviada por correo) -- sin esto,
# "import weasyprint" falla con OSError buscando libgobject/libpango.
RUN apt-get update && apt-get install -y --no-install-recommends \
    libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
# El pip de la imagen base tenia avisos de seguridad (solo se usa al construir).
RUN pip install --no-cache-dir --upgrade "pip>=26.2"     && pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 8000

CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]
