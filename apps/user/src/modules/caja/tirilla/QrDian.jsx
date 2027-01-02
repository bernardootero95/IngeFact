import { useEffect, useState } from "react";
import QRCode from "qrcode";

export default function QrDian({ texto, tamano, onListo }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let vigente = true;
    QRCode.toDataURL(texto, { margin: 0, width: tamano * 3, errorCorrectionLevel: "M" })
      .then((url) => vigente && setSrc(url))
      .catch(() => vigente && onListo?.());
    return () => {
      vigente = false;
    };
  }, [texto, tamano, onListo]);
  return src && <img src={src} onLoad={onListo} alt="Código QR de la factura en la DIAN" width={tamano} height={tamano} className="mx-auto my-1" />;
}
