#!/bin/sh
set -eu
fetch() {
 mkdir -p "data/$1"
 for file in config.json tokenizer.json tokenizer_config.json special_tokens_map.json model.safetensors; do
 curl -fsSL --retry 2 "https://huggingface.co/$2/resolve/$3/$file" -o "data/$1/$file"
 done
}
fetch cross cross-encoder/ms-marco-MiniLM-L2-v2 1b5cd67b15209f24824c50370e0397743aa9b787
fetch reader deepset/tinyroberta-squad2 12b287c9df677e28b07f0a023850dba68c997dbf
