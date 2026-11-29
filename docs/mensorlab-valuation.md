
# Histórico de valoración de MensorLab

El panel de PER NTM calcula el múltiplo con el cierre de la sesión y el BPA previsto a 12 meses que ya estaba disponible en ese cierre. Requiere datos point-in-time con derechos de almacenamiento y visualización. El PER publicado en la vista de valoración usa el horizonte que declara la fuente.

## Activación

1. Valida una muestra real del proveedor. Comprueba clases de acciones, moneda, ajustes por desdoblamientos, hora de disponibilidad del consenso, cierres y derechos de redistribución.
2. Configura en los secretos de Supabase `MENSORLAB_PIT_PROVIDER` como `factset`, `lseg` o `licensed`. Activa por separado `MENSORLAB_PIT_STORAGE_ALLOWED=1`, `MENSORLAB_PIT_DISPLAY_ALLOWED=1` y, si se autoriza la descarga, `MENSORLAB_PIT_EXPORT_ALLOWED=1`. El volumen solicitado, los permisos y la fecha efectiva del acceso dependen del contrato.
3. Entrega el archivo normalizado `consensus-ntm.json` al bucket privado `mensorlab-private` con credenciales de servidor. Usa una exportación automatizada del proveedor o un proceso de importación operado por el administrador. El trabajo de Supabase recoge las actualizaciones a las 01:15 UTC y repite la comprobación a las 03:15 UTC. Si hay más de 6.000 filas o 2,4 MB, entrega lotes sucesivos después de verificar la importación del anterior.

El JSON tiene `version: 1`, `provider`, `horizon: "NTM"` y un arreglo `observations`. Por fila se requieren `symbol`, `session` (fecha de negociación), `closeAt`, `availableAt` (marcas ISO 8601 con zona), `close`, `eps`, `currency`, `epsCurrency`, `shareBasis`, `epsShareBasis` y `basis` (`adjusted` o `reported`). Las claves de moneda y base por acción deben coincidir. Cambia la clave de base cuando exista una discontinuidad en los ajustes o la definición. La importación conserva la primera observación aceptada de cada proveedor, activo y sesión. Los permisos de descarga se aplican tanto en la importación como en la visualización.

El servicio usa el secreto de Cron existente. Los registros del worker indican si la importación está desactivada, en espera o completada y el número de observaciones nuevas. La consulta de mercado y la visualización funcionan independientemente del trabajo.
