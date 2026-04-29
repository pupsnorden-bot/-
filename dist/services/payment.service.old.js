import { ADMIN_IDS, SUCCESS_PRO_UPGRADE } from '../config/constants.js';
import { getDb } from '../libs/firebase.js';
import { logger } from '../libs/logger.js';
const toDate = (value) => {
    if (value instanceof Date) {
        return value;
    }
    if (typeof value === 'object' &&
        value !== null &&
        'toDate' in value &&
        typeof value.toDate === 'function') {
        return value.toDate();
    }
    return new Date();
};
export const handlePreCheckoutQuery = async (ctx) => {
    try {
        const payload = ctx.preCheckoutQuery.invoice_payload;
        if (!payload || !payload.startsWith('pro_')) {
            await ctx.answerPreCheckoutQuery(false, 'Не удалось распознать тип подписки.');
            return;
        }
        await ctx.answerPreCheckoutQuery(true);
        logger.info({ userId: ctx.from.id, payload }, 'Pre-checkout query answered');
    }
    catch (error) {
        logger.error({ err: error }, 'Error handling pre-checkout query');
        await ctx.answerPreCheckoutQuery(false, 'Ошибка обработки платежа.');
    }
};
export const handleSuccessfulPayment = async (ctx) => {
    try {
        const payload = ctx.message.successful_payment.invoice_payload;
        const userId = ctx.from.id.toString();
        const durationMatch = payload.match(/pro_(\d+)month/);
        if (!durationMatch) {
            logger.warn({ payload, userId }, 'Invalid payload for successful payment');
            await ctx.reply('Платёж прошёл, но срок подписки не удалось определить. Напиши в поддержку, и мы быстро поможем.');
            return;
        }
        const months = Number.parseInt(durationMatch[1], 10);
        await activatePro(userId, months);
        await ctx.reply(SUCCESS_PRO_UPGRADE);
        logger.info({ userId, payload, months }, 'Successful payment processed');
    }
    catch (error) {
        logger.error({ err: error }, 'Error handling successful payment');
        await ctx.reply('Платёж прошёл, но подписку не удалось обновить автоматически. Напиши в поддержку — всё поправим.');
    }
};
export const handlePhotoUpload = async (ctx, bot) => {
    try {
        const photo = ctx.message.photo?.[ctx.message.photo.length - 1];
        if (!photo) {
            await ctx.reply('Не удалось получить фото чека. Попробуй отправить изображение ещё раз.');
            return;
        }
        const fileId = photo.file_id;
        const userId = ctx.from.id.toString();
        const db = getDb();
        const paymentRef = db.collection('payments').doc();
        await paymentRef.set({
            id: paymentRef.id,
            userId,
            amount: 0,
            currency: 'manual',
            status: 'pending',
            type: 'manual',
            fileId,
            createdAt: new Date(),
            updatedAt: new Date(),
        });
        const caption = [
            `Новый чек на ручную проверку от пользователя ${userId}`,
            `Payment ID: ${paymentRef.id}`,
        ].join('\n');
        for (const adminId of ADMIN_IDS) {
            try {
                await bot.telegram.sendPhoto(adminId, fileId, {
                    caption,
                    reply_markup: {
                        inline_keyboard: [
                            [
                                { text: 'Принять', callback_data: `accept_payment:${paymentRef.id}` },
                                { text: 'Отклонить', callback_data: `reject_payment:${paymentRef.id}` },
                            ],
                        ],
                    },
                });
            }
            catch (error) {
                logger.error({ err: error, adminId, paymentId: paymentRef.id }, 'Error notifying admin');
            }
        }
        await ctx.reply('Чек отправлен на проверку. Как только администратор подтвердит оплату, подписка обновится автоматически.');
        logger.info({ userId, fileId, paymentId: paymentRef.id }, 'Manual payment request submitted');
    }
    catch (error) {
        logger.error({ err: error }, 'Error handling photo upload');
        await ctx.reply('Не удалось отправить чек на проверку. Попробуй ещё раз чуть позже.');
    }
};
export const handleAdminDecision = async (ctx, decision) => {
    try {
        const paymentId = ctx.callbackQuery.data.split(':')[1];
        const adminId = ctx.from.id;
        if (!ADMIN_IDS.includes(adminId)) {
            await ctx.answerCbQuery('У тебя нет прав для этого действия.');
            return;
        }
        const db = getDb();
        const paymentRef = db.collection('payments').doc(paymentId);
        const paymentDoc = await paymentRef.get();
        if (!paymentDoc.exists) {
            await ctx.answerCbQuery('Платёж не найден.');
            return;
        }
        const payment = paymentDoc.data();
        if (decision === 'accept') {
            await paymentRef.update({
                status: 'completed',
                updatedAt: new Date(),
            });
            await activatePro(payment.userId, 1);
            try {
                await ctx.telegram.sendMessage(payment.userId, SUCCESS_PRO_UPGRADE);
            }
            catch (error) {
                logger.warn({ err: error, userId: payment.userId }, 'Could not notify user about payment acceptance');
            }
            await ctx.answerCbQuery('Платёж подтверждён.');
            await ctx.editMessageReplyMarkup({ inline_keyboard: [] });
            logger.info({ paymentId, userId: payment.userId, adminId }, 'Manual payment accepted');
            return;
        }
        await paymentRef.update({
            status: 'rejected',
            updatedAt: new Date(),
        });
        try {
            await ctx.telegram.sendMessage(payment.userId, 'Проверка чека не прошла. Если это ошибка, свяжись с поддержкой и приложи чек повторно.');
        }
        catch (error) {
            logger.warn({ err: error, userId: payment.userId }, 'Could not notify user about payment rejection');
        }
        await ctx.answerCbQuery('Платёж отклонён.');
        await ctx.editMessageReplyMarkup({ inline_keyboard: [] });
        logger.info({ paymentId, userId: payment.userId, adminId }, 'Manual payment rejected');
    }
    catch (error) {
        logger.error({ err: error }, 'Error handling admin decision');
        await ctx.answerCbQuery('Не удалось обработать решение по платежу.');
    }
};
export const activatePro = async (userId, months) => {
    try {
        const db = getDb();
        const userRef = db.collection('users').doc(userId);
        const userDoc = await userRef.get();
        const now = new Date();
        let proExpiry = new Date(now);
        if (userDoc.exists) {
            const userData = userDoc.data();
            const currentExpiry = userData.proExpiry ? toDate(userData.proExpiry) : now;
            proExpiry = currentExpiry > now ? new Date(currentExpiry) : new Date(now);
        }
        proExpiry.setMonth(proExpiry.getMonth() + months);
        await userRef.set({
            isPro: true,
            proExpiry,
            updatedAt: now,
        }, { merge: true });
        logger.info({ userId, months, proExpiry }, 'Pro subscription activated');
        return true;
    }
    catch (error) {
        logger.error({ err: error, userId, months }, 'Error activating Pro subscription');
        return false;
    }
};
//# sourceMappingURL=payment.service.old.js.map