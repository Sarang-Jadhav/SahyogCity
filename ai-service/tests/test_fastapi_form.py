from fastapi import FastAPI, Form, File, UploadFile
from typing import Optional, List, Union
from fastapi.testclient import TestClient
import json

app = FastAPI()

@app.post("/test_form")
async def test_form(
    metadata: Optional[str] = Form(None),
    media_file: Optional[UploadFile] = File(None),
    media_files: Optional[List[UploadFile]] = File(None),
):
    return {"status": "ok", "metadata": metadata}

client = TestClient(app)

def test_form_multipart():
    res = client.post("/test_form", data={"metadata": json.dumps({"title": "hello"})})
    assert res.status_code == 200, res.text
    print("TEST PASSED:", res.json())

if __name__ == "__main__":
    test_form_multipart()
