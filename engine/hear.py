# Reads 16 kHz mono samples from standard input and prints the words with their times, one JSON line each. Started by listen.mjs.
import json, sys
from vosk import Model, KaldiRecognizer, SetLogLevel
SetLogLevel(-1)
rec = KaldiRecognizer(Model(sys.argv[1]), 16000)
rec.SetWords(True)
def show(text):
    for w in json.loads(text).get("result", []):
        print(json.dumps({"word": w["word"], "start": round(w["start"], 3), "end": round(w["end"], 3), "conf": round(w.get("conf", 1), 3)}, ensure_ascii=False), flush=True)
done = 0
while True:
    data = sys.stdin.buffer.read(16000)
    if not data: break
    done += len(data)
    if rec.AcceptWaveform(data): show(rec.Result())
    print(json.dumps({"at": done / 32000}), flush=True)
show(rec.FinalResult())
