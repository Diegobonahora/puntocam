// PuntoCam: parámetros de funcionamiento (se pueden editar directamente en GitHub).
const PARAM = {
  version: "v1.0",
  resolucionAnalisis: 320,   // ancho de la imagen que se analiza
  cuadrosPorSegundo: 15,
  sensibilidad: 6,           // valor inicial, de 1 (estricto) a 10 (permisivo)
  msConfirmar: 300,          // tiempo que el punto debe quedarse quieto
  msObjetoFijo: 1500,        // una mancha quieta más tiempo que esto se ignora
  msAprendizaje: 2000,       // al encender, aprende los objetos rojos fijos
  msPausaTrasFoto: 2500,
  manchaMin: 3,
  manchaMax: 150,
  alargadoMax: 1.8,          // 1 = redondo perfecto
  rellenoMin: 0.4,
  radioMovimiento: 10,       // cuánto puede moverse el punto y seguir siendo el mismo
  msPerdida: 500,
  radioMarcaPct: 0.045,      // tamaño de la marca respecto del ancho de la foto
  calidadJpg: 0.9
};
