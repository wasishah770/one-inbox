import { Module } from '@nestjs/common';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { Mailer, NoMailer } from './mailer.js';
import { SmtpMailer } from './smtp-mailer.js';

@Module({
  providers: [
    {
      provide: Mailer,
      inject: [APP_ENV],
      useFactory: ({ mail }: AppEnv): Mailer =>
        mail === null ? new NoMailer() : new SmtpMailer(mail),
    },
  ],
  exports: [Mailer],
})
export class MailModule {}
