FROM python:3.11-slim

WORKDIR /app

# Install CPU-only torch (avoids downloading the huge CUDA wheel)
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Ensure model directory exists so weight file can be written on first start
RUN mkdir -p /app/model

CMD ["python", "main.py"]
