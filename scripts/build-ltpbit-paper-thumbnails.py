"""Build the LTP-BIT website figures from the author's arXiv source PDFs.

The source directory must contain ``fig1.pdf`` (learning mechanism),
``fig2.pdf`` and ``fig3.pdf`` (method diagnostics), and ``fig4.pdf``
(P-DART architecture). The website keeps Fig. 1 as the first frame and builds
one landscape second frame with Fig. 4 on the left and Figs. 2/3 stacked on the
right. No source figure is cropped, stretched, or rotated.
"""

from argparse import ArgumentParser
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "src" / "assets" / "papers"
WIDTHS = (480, 960)
SOURCE_FIGURES = {
    "mechanism": "fig1.pdf",
    "architecture": "fig4.pdf",
    "prior_scaling": "fig2.pdf",
    "feature_recovery": "fig3.pdf",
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


def method_composite(figures: dict[str, Image.Image]) -> Image.Image:
    """Place architecture left and the two method diagnostics right."""

    def at_height(image: Image.Image, target_height: int) -> Image.Image:
        target_width = round(image.width * target_height / image.height)
        return image.resize((target_width, target_height), Image.Resampling.LANCZOS)

    def at_width(image: Image.Image, target_width: int) -> Image.Image:
        target_height = round(image.height * target_width / image.width)
        return image.resize((target_width, target_height), Image.Resampling.LANCZOS)

    architecture = at_height(figures["architecture"], 952)
    prior_scaling = at_width(figures["prior_scaling"], 780)
    feature_recovery = at_width(figures["feature_recovery"], 780)

    canvas = Image.new("RGB", (1700, 1000), "white")
    canvas.paste(architecture, (24, 24))
    right_x = 896
    canvas.paste(prior_scaling, (right_x, 24))
    canvas.paste(feature_recovery, (right_x, 24 + prior_scaling.height + 16))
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
        figures: dict[str, Image.Image] = {}
        for name, filename in SOURCE_FIGURES.items():
            source_pdf = args.source_dir / filename
            if not source_pdf.is_file():
                raise FileNotFoundError(source_pdf)
            rendered = render_pdf(source_pdf, temporary_dir / name)
            with Image.open(rendered) as opened:
                figures[name] = opened.convert("RGB")

        outputs = {
            "ltpbit-mechanism": figures["mechanism"],
            "ltpbit-method-composite": method_composite(figures),
        }
        for name, image in outputs.items():
            generated = [encode(image, name, width) for width in WIDTHS]
            summary = "; ".join(
                f"{path.name} {path.stat().st_size:,} B" for path in generated
            )
            print(f"{name} -> {summary}")


if __name__ == "__main__":
    main()
