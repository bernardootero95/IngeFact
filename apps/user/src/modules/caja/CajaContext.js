import { createContext, useContext } from "react";

export const CajaContext = createContext(null);

/** { estado, recargar, ponerTurno, carrito, setCarrito, vaciar } */
export const useCaja = () => useContext(CajaContext);
