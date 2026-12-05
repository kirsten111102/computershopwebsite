const amqp = require('amqplib');
const QUEUE = 'shop.events';
(async function consume() {
  while (true) {
    try {
      const connection = await amqp.connect(process.env.AMQP_URL);
      const channel = await connection.createChannel();
      await channel.assertQueue(QUEUE, { durable: true });
      channel.prefetch(5);
      console.log('Notification worker is consuming shop.events');
      channel.consume(QUEUE, async message => {
        if (!message) return;
        try {
          const event = JSON.parse(message.content.toString());
          // Replace this adapter with SMTP/email or another notification provider when configured.
          console.log('[ASYNC NOTIFICATION]', JSON.stringify({ type: event.type, email: event.email, occurredAt: event.occurredAt }));
          channel.ack(message);
        } catch (error) { console.error('Invalid event:', error.message); channel.nack(message, false, false); }
      });
      await new Promise(resolve => connection.once('close', resolve));
    } catch (error) { console.error('Worker connection failed; retrying:', error.message); await new Promise(resolve => setTimeout(resolve, 3000)); }
  }
})();
