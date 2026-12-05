const http = require('http');
const amqp = require('amqplib');
const PORT = Number(process.env.PORT || 3200);
const QUEUE = 'shop.events';
let channel;

async function connectQueue() {
  while (!channel) {
    try {
      const connection = await amqp.connect(process.env.AMQP_URL);
      channel = await connection.createChannel();
      await channel.assertQueue(QUEUE, { durable: true });
      connection.on('close', () => { channel = null; });
    } catch (error) {
      console.error('RabbitMQ unavailable; retrying:', error.message);
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }
}

const server = http.createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json');
  if (req.method === 'GET' && req.url === '/health') { res.end(JSON.stringify({ ok: true })); return; }
  if (req.method !== 'POST' || req.url !== '/events') { res.statusCode = 404; res.end(JSON.stringify({ message: 'Not found' })); return; }
  let body = '';
  req.on('data', chunk => { body += chunk; if (body.length > 65536) req.destroy(); });
  req.on('end', () => {
    try {
      const event = JSON.parse(body);
      if (!event.type || typeof event.type !== 'string') throw new Error('Event type is required');
      if (!channel) throw new Error('Message broker is not ready');
      channel.sendToQueue(QUEUE, Buffer.from(JSON.stringify({ ...event, occurredAt: new Date().toISOString() })), { persistent: true, contentType: 'application/json' });
      res.statusCode = 202;
      res.end(JSON.stringify({ accepted: true }));
    } catch (error) { res.statusCode = 400; res.end(JSON.stringify({ accepted: false, message: error.message })); }
  });
});

connectQueue().then(() => server.listen(PORT, '0.0.0.0', () => console.log(`Event service listening on ${PORT}`)));
