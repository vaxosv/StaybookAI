import { ConflictException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';
import { capturePayPalOrder, createPayPalOrder, paypalConfig } from './paypal';
import { PostgresBillingStore } from './postgres-billing.store';
import { isSubscriptionActive } from './subscription';

@Injectable()
export class BillingService {
  constructor(
    private readonly config: AppConfigService,
    private readonly store: PostgresBillingStore,
  ) {}

  private checkoutConfig() {
    return paypalConfig({ local: this.config.local, origin: this.config.origin });
  }

  publicPayPalConfig() {
    const config = this.checkoutConfig();
    return config
      ? {
          clientId: config.id,
          mode: config.mode,
          amount: config.amount.value,
          currency: config.amount.currency_code,
        }
      : null;
  }

  async createOrder(userId: string) {
    const config = this.checkoutConfig();
    if (!config) throw new ServiceUnavailableException('PayPal checkout is unavailable.');
    if (isSubscriptionActive(await this.store.subscription(userId))) {
      throw new ConflictException('Your subscription is already active.');
    }
    const order = await createPayPalOrder(config, this.config.origin);
    await this.store.savePayPalOrder(userId, order.id, config.mode, config.amount);
    return order;
  }

  async captureOrder(userId: string, orderId: string) {
    const config = this.checkoutConfig();
    if (!config) throw new ServiceUnavailableException('PayPal checkout is unavailable.');
    return this.store.completePayPalOrder(
      userId,
      orderId,
      config.mode,
      amount => capturePayPalOrder(config, orderId, amount),
    );
  }

  unsubscribe(userId: string) {
    return this.store.deactivateSubscription(userId);
  }

  subscription(userId: string) {
    return this.store.subscription(userId);
  }
}
