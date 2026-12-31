"""Genera las frases de Cacho con Chatterbox Multilingual 0.1.7 (Python 3.11, corre local).

    pip install chatterbox-tts==0.1.7
    python scripts/voces/generar.py salida/ "Frase uno" "Frase dos"

Deja un wav por frase. Después hay que escucharlo, cortar lo que sobre al final y pasarlo por
procesar.sh con el nombre que da voiceFile() en js/phrases.js.
referencia.mp3 es del corpus argentino de Google (OpenSLR 61, CC BY-SA 4.0), con el tono bajado.
"""
import re
import sys
from pathlib import Path

import soundfile as sf
import torch
from chatterbox.mtl_tts import ChatterboxMultilingualTTS


def porteno(text):
    """El modelo lee "yo" a la española: escrito con sh sale rioplatense."""
    text = re.sub(r"(?i)ll(?=[aeiouáéíóú])", "sh", text)
    text = re.sub(r"(?i)\by(?=[aeiouáéíóú])", "sh", text)
    text = re.sub(r"(?<=[aeiouáéíóú])y(?=[aeiouáéíóú])", "sh", text)
    return text if re.search("[?¡]", text) else f"¡{text.rstrip('.')}!"


out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
model = ChatterboxMultilingualTTS.from_pretrained("mps" if torch.backends.mps.is_available() else "cpu")
model.prepare_conditionals(str(Path(__file__).with_name("referencia.mp3")), exaggeration=0.95)
for i, text in enumerate(sys.argv[2:]):
    torch.manual_seed(12)
    wav = model.generate(porteno(text), language_id="es", exaggeration=0.95, cfg_weight=0.3)
    sf.write(out / f"{i + 1}.wav", wav.squeeze().cpu().numpy(), model.sr)
