"""Build the LTP-BIT website figures from the author's arXiv source PDFs.

The source directory must contain ``fig1.pdf`` (learning mechanism) and
``fig4.pdf`` (P-DART architecture). The PDFs stay outside the website repo;
only responsive WebP derivatives are written to the public asset bundle.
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


def horizontalize_architecture(source: Image.Image) -> Image.Image:
    """Reflow Fig. 4's three panels for the website's landscape media slot.

    Each panel is cropped and scaled independently with its original aspect
    ratio. Nothing is rotated or stretched; only the paper's portrait panel
    arrangement is changed to (a) | (b) | (c), followed by the original key.
    """
    width, height = source.size
    split_x = round(width * 0.595)
    split_y = round(height * 0.63)
    content_bottom = round(height * 0.955)

    panel_a = source.crop((0, 0, split_x, split_y))
    panel_b = source.crop((round(width * 0.593), 0, width, content_bottom))
    panel_c = source.crop((0, split_y, split_x, content_bottom))
    legend = source.crop((0, content_bottom, width, height))

    def at_height(image: Image.Image, target_height: int) -> Image.Image:
        target_width = round(image.width * target_height / image.height)
        return image.resize((target_width, target_height), Image.Resampling.LANCZOS)

    panel_a = at_height(panel_a, 900)
    panel_b = at_height(panel_b, 900)
    panel_c = at_height(panel_c, 600)
    legend = at_height(legend, 92)

    canvas = Image.new("RGB", (2100, 1050), "white")
    gap = 18
    x = 10
    canvas.paste(panel_a, (x, 15))
    x += panel_a.width + gap
    canvas.paste(panel_b, (x, 15))
    x += panel_b.width + gap
    canvas.paste(panel_c, (x, 165))
    canvas.paste(legend, ((canvas.width - legend.width) // 2, 945))
    return canvas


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
                if name == "ltpbit-architecture":
                    image = horizontalize_architecture(image)
                generated = [encode(image, name, width) for width in WIDTHS]
            summary = "; ".join(
                f"{path.name} {path.stat().st_size:,} B" for path in generated
            )
            print(f"{filename} -> {summary}")


if __name__ == "__main__":
    main()
