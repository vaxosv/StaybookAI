import { z } from 'zod';
import { paypalOrderId } from './paypal';

export const captureOrder = z.strictObject({ orderId: paypalOrderId });
