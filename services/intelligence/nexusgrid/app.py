import asyncio
import logging
import os
from contextlib import asynccontextmanager, suppress
from fastapi import FastAPI, HTTPException
from .worker import run_once, load_artifact

state = {"modelVersion": None, "lastSuccess": None, "lastError": None, "windows": 0}


async def loop():
    from datetime import datetime, timezone

    while True:
        try:
            state["windows"] = await asyncio.to_thread(run_once)
            state["lastSuccess"] = datetime.now(timezone.utc).isoformat()
            state["lastError"] = None
        except Exception:
            logging.exception("Intelligence window job failed")
            state["lastError"] = "Window job failed; inspect worker logs"
        await asyncio.sleep(30)


@asynccontextmanager
async def lifespan(app):
    artifact = load_artifact()
    state["modelVersion"] = artifact["metadata"]["model_version"]
    task = asyncio.create_task(loop())
    yield
    task.cancel()
    with suppress(asyncio.CancelledError):
        await task


app = FastAPI(title="NexusGrid Intelligence", version="1.0.0", lifespan=lifespan)


@app.get("/health")
def health():
    if state["lastError"]:
        raise HTTPException(status_code=503, detail=state)
    return {"status": "ok", **state}


@app.get("/model")
def model():
    return load_artifact()["metadata"]
