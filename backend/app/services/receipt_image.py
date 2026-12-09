"""پردازش تصویر رسید پرداخت: اعتبارسنجی، حذف متادیتا (EXIF) و تبدیل به WebP."""
import warnings
from io import BytesIO

from PIL import Image, ImageOps

MAX_RECEIPT_BYTES = 4 * 1024 * 1024  # کمتر از client_max_body_size انجینکس (۵ مگابایت)
MAX_RECEIPT_PIXELS = 25_000_000
MAX_RECEIPT_DIMENSION = 2000  # برای خوانا ماندن متن رسید کمی بزرگ‌تر از تصاویر محصول
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}

Image.MAX_IMAGE_PIXELS = MAX_RECEIPT_PIXELS


class ReceiptImageError(ValueError):
    pass


def process_receipt_image(raw: bytes) -> bytes:
    if not raw:
        raise ReceiptImageError("فایل تصویر خالی است")
    if len(raw) > MAX_RECEIPT_BYTES:
        raise ReceiptImageError("حجم تصویر رسید نباید بیشتر از ۴ مگابایت باشد")

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)

            with Image.open(BytesIO(raw)) as probe:
                detected = probe.format
                probe.verify()

            if detected not in ALLOWED_FORMATS:
                raise ReceiptImageError("فرمت مجاز تصویر فقط JPEG، PNG و WebP است")

            with Image.open(BytesIO(raw)) as source:
                image = ImageOps.exif_transpose(source)
                image.load()

                if image.width * image.height > MAX_RECEIPT_PIXELS:
                    raise ReceiptImageError("ابعاد تصویر بیش از حد مجاز است")

                has_alpha = "A" in image.getbands() or "transparency" in image.info
                image = image.convert("RGBA" if has_alpha else "RGB")
                image.thumbnail((MAX_RECEIPT_DIMENSION, MAX_RECEIPT_DIMENSION), Image.Resampling.LANCZOS)

                output = BytesIO()
                image.save(output, format="WEBP", quality=85, method=6)
                return output.getvalue()
    except ReceiptImageError:
        raise
    except Exception:
        raise ReceiptImageError("فایل ارسالی تصویر معتبر یا قابل پردازش نیست") from None
