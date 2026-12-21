import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { RulesService } from './rules.service';

@Global()
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  providers: [RulesService],
  exports: [RulesService],
})
export class AppConfigModule {}
