// Carga apps/api/.env (función nativa de Node 20.12+). En producción las
// variables llegan del entorno y el archivo puede no existir.
try {
  process.loadEnvFile();
} catch {
  /* sin archivo .env */
}
