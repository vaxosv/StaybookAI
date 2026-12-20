import { Module } from '@nestjs/common';
import { ModelClient } from './model-client';

@Module({
  providers: [ModelClient],
  exports: [ModelClient],
})
export class AiModule {}
