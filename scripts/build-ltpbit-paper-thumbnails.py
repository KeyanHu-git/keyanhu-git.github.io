"""Build the LTP-BIT website figures from the author's arXiv source PDFs.

The source directory must contain ``fig1.pdf`` (learning mechanism),
``fig2.pdf`` and ``fig3.pdf`` (method diagnostics), and ``fig4.pdf``
(P-DART architecture). The PDFs stay outside the website repo; only responsive
WebP derivatives are written to the public asset bundle.
"""

from argparse import ArgumentParser
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "src" / "assets" / "papers"
WIDTHS = (480, 960)
FIGURES = {
    "ltpbit-mechanism": "fig1.pdf",
    "ltpbit-architecture": "fig4.pdf",
    "ltpbit-prior-scaling": "fig2.pdf",
    "ltpbit-feature-recovery": "fig3.pdf",
}


def render_pdf(source: Path, destination_stem: Path) -> Path:
    run(
        [
            "pdftoppm",
            "-png",
            "-singlefile",
            "-r",
            "300",
            str(source),
            str(destination_stem),
        ],
        check=True,
    )
    return destination_stem.with_suffix(".png")


def encode(source: Image.Image, name: str, width: int) -> Path:
    height = max(1, round(source.height * width / source.width))
    resized = source.resize((width, height), Image.Resampling.LANCZOS)
    destination = OUTPUT / f"{name}-{width}.webp"
    resized.save(destination, "WEBP", quality=88, method=6, exact=True)
    return destination


def main() -> None:
    parser = ArgumentParser()
    parser.add_argument(
        "source_dir",
        type=Path,
        help="Path to the arXiv manuscript's images directory",
    )
    args = parser.parse_args()

    OUTPUT.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="ltpbit-paper-") as temporary:
        temporary_dir = Path(temporary)
        for name, filename in FIGURES.items():
            source_pdf = args.source_dir / filename
            if not source_pdf.is_file():
                raise FileNotFoundError(source_pdf)
            rendered = render_pdf(source_pdf, temporary_dir / name)
            with Image.open(rendered) as opened:
                image = opened.convert("RGB")
                generated = [encode(image, name, width) for width in WIDTHS]
            summary = "; ".join(
                f"{path.name} {path.stat().st_size:,} B" for path in generated
            )
            print(f"{filename} -> {summary}")


if __name__ == "__main__":
    main()
