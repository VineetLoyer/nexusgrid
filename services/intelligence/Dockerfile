FROM python:3.11-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OMP_NUM_THREADS=2
COPY requirements.lock .
RUN pip install --no-cache-dir -r requirements.lock
COPY nexusgrid nexusgrid
RUN useradd --uid 10001 --create-home nexusgrid && mkdir -p models reports && chown -R nexusgrid:nexusgrid /app
USER nexusgrid
RUN python -m nexusgrid.train --nodes 20
EXPOSE 8000
CMD ["uvicorn","nexusgrid.app:app","--host","0.0.0.0","--port","8000"]
