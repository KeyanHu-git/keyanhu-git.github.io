"""Build responsive paper-card images from the public source figures.

The website displays these figures at roughly 21vw, so shipping multi-megabyte
publication PNGs wastes download, decode, and GPU texture bandwidth. This
script preserves aspect ratio and generates 480w/960w WebP derivatives: 480w
serves phones, while 960w keeps desktop cards crisp at high device DPR.
"""

from io import BytesIO
from pathlib import Path
from urllib.request import Request, urlopen

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "src" / "assets" / "papers"
WIDTHS = (480, 960)

SOURCES = {
    "idgbr-overview": "https://raw.githubusercontent.com/KeyanHu-git/IDGBR/main/images/overview_figure.png",
    "idgbr-architecture": "https://raw.githubusercontent.com/KeyanHu-git/IDGBR/main/images/Model_architecture.png",
    "pscnet-workflow": "https://arxiv.org/html/2510.10244/x2.png",
    "pscnet-temporal": "https://arxiv.org/html/2510.10244/x7.png",
    "pscnet-spatial": "https://arxiv.org/html/2510.10244/x9.png",
    "schanger-comparison": "https://arxiv.org/html/2503.20734/x7.png",
    "schanger-architecture": "https://arxiv.org/html/2503.20734/x6.png",
    "schanger-module": "https://arxiv.org/html/2503.20734/x2.png",
}


def download(url: str) -> bytes:
    request = Request(url, headers={"User-Agent": "KeyanHu-site-assets/1.0"})
    with urlopen(request, timeout=60) as response:
        return response.read()


def encode(source: Image.Image, name: str, width: int) -> tuple[Path, tuple[int, int]]:
    target_width = min(width, source.width)
    target_height = max(1, round(source.height * target_width / source.width))
    resized = source.resize((target_width, target_height), Image.Resampling.LANCZOS)
    destination = OUTPUT / f"{name}-{width}.webp"
    resized.save(destination, "WEBP", quality=88, method=6, exact=True)
    return destination, resized.size


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    source_total = 0
    output_total = 0
    for name, url in SOURCES.items():
        payload = download(url)
        source_total += len(payload)
        with Image.open(BytesIO(payload)) as opened:
            opened.load()
            source = opened.convert("RGBA") if opened.mode in {"RGBA", "LA"} else opened.convert("RGB")
            generated = []
            for width in WIDTHS:
                destination, size = encode(source, name, width)
                output_total += destination.stat().st_size
                generated.append(f"{destination.name} {size[0]}x{size[1]} {destination.stat().st_size:,} B")
        print(f"{name}: {len(payload):,} B source -> " + "; ".join(generated))
    print(f"total: {source_total:,} B source -> {output_total:,} B responsive assets")


if __name__ == "__main__":
    main()
