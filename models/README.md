# Freistellen

Das kleine [U²-NetP von Qin et al.](https://github.com/xuebinqin/U-2-Net) findet den Vordergrund eines Fotos. Die [ONNX-Datei](https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx) stammt aus dem Projekt [rembg](https://github.com/danielgatis/rembg/blob/main/rembg/sessions/u2netp.py). Die [Lizenz des Originalprojekts](LICENSE) liegt bei. Das Modell wird unverändert mitgeliefert.

SHA-256 `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8`

Der Server verarbeitet Fotos lokal auf der CPU. Er lädt beim Freistellen keine Gewichte nach und schickt keine Bilder an einen externen Dienst. Bei einfarbigem Hintergrund genügt die Farbauswahl vom Rand her.
