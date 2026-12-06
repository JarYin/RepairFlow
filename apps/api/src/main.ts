import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  await app.listen(process.env.PORT ?? 4000);
}
// Not awaited, on purpose. Vercel loads this file with `await import(...)` and then
// waits for a server to start listening. A top-level `await bootstrap()` held the
// import open, and every request failed with INTERNAL_FUNCTION_INVOCATION_FAILED
// ("Application initialization timed out") although Nest had logged that it started.
void bootstrap();
