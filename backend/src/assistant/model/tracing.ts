import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { LangfuseSpanProcessor } from '@langfuse/otel';
import { NodeSDK } from '@opentelemetry/sdk-node';

// Initialize before importing application modules. Incomplete configuration stays disabled.
const enabled = !!(process.env.LANGFUSE_PUBLIC_KEY?.trim() && process.env.LANGFUSE_SECRET_KEY?.trim() && process.env.LANGFUSE_BASE_URL?.trim());
const sdk = enabled ? new NodeSDK({ spanProcessors: [new LangfuseSpanProcessor()] }) : undefined;
sdk?.start();

@Injectable()
export class TracingShutdown implements OnApplicationShutdown {
  async onApplicationShutdown() {
    await sdk?.shutdown().catch(() => console.error('Could not flush Langfuse traces.'));
  }
}
