import { Logger, OnApplicationShutdown } from '@nestjs/common';
import { OnGatewayConnection, OnGatewayInit, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Redis } from 'ioredis';
import type { Namespace, Socket } from 'socket.io';
import { ActorReader } from '../auth/actor';
import { config } from '../config';
import { LIVE, LiveMessage } from './live-message';

/** Sends new positions to open maps. A company joins only its own room, so it can never receive another company's trucks. */
@WebSocketGateway({ namespace: 'live', cors: { origin: config.WEB_ORIGIN.split(',') } })
export class LiveGateway implements OnGatewayInit, OnGatewayConnection, OnApplicationShutdown {
  @WebSocketServer() server!: Namespace;
  private log = new Logger('Live');
  private subscriber?: Redis;
  constructor(private actors: ActorReader) {}

  afterInit() {
    // The sign-in is checked before the connection is accepted.
    this.server.use(async (socket, next) => {
      const actor = await this.actors.read(socket.handshake.auth?.token).catch(() => null);
      if (!actor || actor.group === 'driver' || !actor.companyApproved) return next(new Error('unauthorized'));
      socket.data.actor = actor;
      socket.data.token = socket.handshake.auth.token;
      next();
    });
    this.subscriber = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
    this.subscriber.subscribe(LIVE).catch((e: Error) => this.log.error(e.message));
    this.subscriber.on('message', (_c, text) => {
      const { shipperId, carrierId, ...trip } = JSON.parse(text) as LiveMessage;
      this.server.to(['staff', `company:${shipperId}`, ...(carrierId ? [`company:${carrierId}`] : [])]).emit('trip', trip);
    });
  }

  async handleConnection(socket: Socket) {
    const { actor, token } = socket.data;
    await socket.join(actor.group === 'staff' ? 'staff' : `company:${actor.companyId}`);
    // A session that ends must also stop the map. The web app reconnects with a fresh token.
    const timer = setInterval(async () => { if (!(await this.actors.read(token).catch(() => null))) socket.disconnect(true); }, 60_000);
    socket.on('disconnect', () => clearInterval(timer));
  }

  onApplicationShutdown() { this.subscriber?.disconnect(); }
}
