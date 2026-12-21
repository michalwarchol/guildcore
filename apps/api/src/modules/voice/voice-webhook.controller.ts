import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { VoiceService } from './voice.service';

/**
 * Called by LiveKit, not by clients: no session or CSRF token. The signature
 * covers the raw body, which configureApp leaves as text for this content type.
 */
@ApiExcludeController()
@Controller('voice/livekit')
export class VoiceWebhookController {
  constructor(private readonly voice: VoiceService) {}

  @Post('webhook')
  @HttpCode(HttpStatus.NO_CONTENT)
  async receive(
    @Body() body: unknown,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<void> {
    if (typeof body !== 'string') {
      throw new UnauthorizedException();
    }
    try {
      await this.voice.handleWebhook(body, authorization);
    } catch {
      throw new UnauthorizedException();
    }
  }
}
