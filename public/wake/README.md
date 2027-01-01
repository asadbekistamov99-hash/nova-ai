# Wake phrase models

- `melspectrogram.onnx`, `embedding_model.onnx`: the feature extractor from [openWakeWord](https://github.com/dscripka/openWakeWord), based on Google's speech embedding model (Apache 2.0).
- `nova.bin`: our own last layers for "Hey Nova" and "Stop Nova" (little-endian float32, read by `src/services/wake.ts`). Trained on synthetic Piper voices in English, Kazakh, Russian, Turkish, Ukrainian and Georgian, with [FLEURS](https://huggingface.co/datasets/google/fleurs) (CC BY 4.0) as ordinary speech.
- `general.bin`: 8000 examples of the features in front of the last layer, from the same voices and FLEURS recordings (CC BY 4.0), so that adapting to one voice does not forget the others.
