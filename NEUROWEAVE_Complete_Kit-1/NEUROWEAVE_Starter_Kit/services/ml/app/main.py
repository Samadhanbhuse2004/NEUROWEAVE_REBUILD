from fastapi import FastAPI

app = FastAPI(
    title="NEUROWEAVE Scientific Service",
    version="0.1.0",
    description="Initial service scaffold. Scientific processing endpoints are planned, not yet implemented.",
)

@app.get("/health")
def health() -> dict[str, str]:
    return {"service": "neuroweave-ml", "status": "ok", "stage": "scaffold"}

@app.get("/")
def root() -> dict[str, str]:
    return {"name": "NEUROWEAVE Scientific Service", "status": "scaffold"}
