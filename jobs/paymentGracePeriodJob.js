
const cron = require("node-cron");
const Stripe = require("stripe");

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const prisma = require("../config/db");

const checkExpiredGracePeriods = async () => {
    try {
        const now = new Date();

        //checks many users whos grace period has ended
        const users = await prisma.user.findMany({
            where: {
                paymentGracePeriodEnd: {
                    //less then equal to
                    lte: now,
                },
                stripeSubscriptionId: {
                    not: null,
                },
            },
        });

        //checks each user subscrption
        for (const user of users) {
            try {
                const subscription =
                    await stripe.subscriptions.retrieve(
                        user.stripeSubscriptionId
                    );

                const hasAccess = ["active", "trialing"].includes(
                    subscription.status
                );

                await prisma.user.updateMany({
                    where: {
                        id: user.id,
                        stripeSubscriptionId: user.stripeSubscriptionId,
                        paymentGracePeriodEnd: user.paymentGracePeriodEnd,
                    },
                    data: {
                        tier: hasAccess ? "PRO" : "FREE",
                        paymentGracePeriodEnd: null,
                    },
                });

                if (!hasAccess) {
                    console.log(
                        `User ${user.id} downgraded to FREE due to unpaid subscription`
                    );
                }
            } catch (error) {
                console.error(
                    `Failed to check subscription for user ${user.id}:`,
                    error.message
                );
            }
        }
    } catch (error) {
        console.error("Grace period job failed:", error);
    }
};

// Runs every hour
cron.schedule("0 * * * *", checkExpiredGracePeriods);

module.exports = checkExpiredGracePeriods;
