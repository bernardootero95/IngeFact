"""Cantidad de una linea de venta: hasta 3 decimales (0,125 kg)."""

DECIMALES_CANTIDAD = 3


def cantidad_valida(valor: float) -> float:
    """La redondea a los decimales que se guardan, para que el subtotal se
    calcule con la misma cantidad que queda en el documento."""
    valor = round(valor, DECIMALES_CANTIDAD)
    if valor <= 0:
        raise ValueError("La cantidad debe ser mayor a 0.")
    return valor


def formatear_cantidad(valor) -> str:
    """Como se escribe en un documento: sin ceros de relleno y con coma
    decimal (2 y no 2.000, que se leeria como dos mil)."""
    texto = f"{float(valor):,.{DECIMALES_CANTIDAD}f}".rstrip("0").rstrip(".")
    return texto.translate(str.maketrans(",.", ".,"))
