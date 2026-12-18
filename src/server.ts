import { app } from './app.js';
import { env } from './config/env.js';

app.listen(env.PORT, env.HOST, () => {
  console.log(
    `Brazil Economic Data API listening at http://${env.HOST}:${env.PORT}`,
  );
});
