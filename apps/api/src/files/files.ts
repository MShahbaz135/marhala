import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, Injectable, Param, PayloadTooLargeException, Post, Res, StreamableFile, UploadedFile, UseFilters, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiProduces, ApiTags } from '@nestjs/swagger';
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { Response } from 'express';
import { createZodDto } from 'nestjs-zod';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { z } from 'zod';
import { Actor, AllowPending, may, Me, type Permission } from '../common/access';
import { Doc } from '../common/docs';
import { IdParam, uuid } from '../common/dto';
import { AppError, toErrorBody } from '../common/errors';
import { config } from '../config';
import { Database, Db, Tx } from '../db';
import { files, userRole } from '../db/schema';

const MAX_BYTES = 10 * 1024 * 1024;
/** The type is read from the first bytes. The name and the type that the sender claims are ignored. */
export function sniff(b: Buffer): { mime: string; ext: string } | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return { mime: 'image/png', ext: 'png' };
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  if (b.toString('latin1', 0, 5) === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' };
  return null;
}

@Injectable()
export class FilesService {
  private root = resolve(config.STORAGE_DIR);
  constructor(private db: Db) {}

  async save(actor: Actor, content: Buffer | undefined) {
    const type = content && content.length <= MAX_BYTES ? sniff(content) : null;
    if (!content || !type) throw new AppError('wrong_file');
    const id = randomUUID();
    const storageKey = `files/${id.slice(0, 2)}/${id}.${type.ext}`;
    const path = join(this.root, storageKey);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
    await this.db.q.insert(files).values({ id, uploadedBy: actor.id, companyId: actor.companyId, mimeType: type.mime, sizeBytes: content.length, storageKey });
    return { id, mimeType: type.mime, sizeBytes: content.length };
  }

  /** Allowed: the uploader, the owner of a company, driver or vehicle document, and both companies of an order that the file proves. Staff see the files of the parts they may read. */
  async open(actor: Actor, id: string) {
    const staff = actor.group === 'staff', none = sql`false`;
    const mine = (column: SQL, part: Permission) => staff ? (may(actor, part) ? sql`true` : none) : actor.group === 'driver' ? none : sql`${column} = ${actor.companyId}`;
    const allowed = sql`(${files.uploadedBy} = ${actor.id}
      or exists (select 1 from company_documents d where d.file_id = ${files.id} and ${mine(sql`d.company_id`, 'companies:read')})
      or exists (select 1 from fleet_documents f where f.file_id = ${files.id} and ${mine(sql`f.company_id`, 'fleet:read')})
      or exists (select 1 from orders o where (${mine(sql`o.shipper_id`, 'orders:read')} or ${mine(sql`o.carrier_id`, 'orders:read')})
        and (exists (select 1 from proofs p where p.order_id = o.id and p.file_id = ${files.id}) or exists (select 1 from package_scans s where s.order_id = o.id and s.photo_id = ${files.id})
          or exists (select 1 from stop_attempts a where a.order_id = o.id and a.photo_id = ${files.id}))))`;
    const [file] = await this.db.q.select().from(files).where(and(eq(files.id, id), allowed));
    if (!file) throw new AppError('not_found');
    return { file, stream: createReadStream(join(this.root, file.storageKey)) };
  }

  /** Every file must exist and must have been uploaded by this person. */
  async mustOwn(db: Database | Tx, actor: Actor, ids: string[], imagesOnly = true) {
    const unique = [...new Set(ids)];
    const found = await db.select().from(files).where(and(inArray(files.id, unique), eq(files.uploadedBy, actor.id)));
    if (found.length !== unique.length) throw new AppError('not_found', { field: 'file' });
    if (imagesOnly && found.some((f) => !f.mimeType.startsWith('image/'))) throw new AppError('wrong_file');
  }
}

/** The upload reader stops at 10 MB. Say which files are allowed, not only "too large". */
@Catch(PayloadTooLargeException)
class TooLarge implements ExceptionFilter {
  catch(_: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const { status, body } = toErrorBody(new AppError('wrong_file'), http.getRequest().headers['accept-language']);
    http.getResponse<Response>().status(status).json(body);
  }
}

class FileDto extends createZodDto(z.object({ id: uuid, mimeType: z.string(), sizeBytes: z.int() })) {}

@ApiTags('Files')
@Controller('files')
export class FilesController {
  constructor(private files: FilesService) {}

  @Post() @AllowPending(...userRole.enumValues) @UseFilters(TooLarge) @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_BYTES, files: 1 } }))
  @ApiConsumes('multipart/form-data') @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  @Doc({ summary: 'Upload a photo or document', details: 'JPEG, PNG, WebP or PDF up to 10 MB. Use the returned ID in a scan, proof or document. Saved on this computer in `storage/`.', returns: FileDto, status: 201, errors: ['wrong_file'] })
  upload(@Me() me: Actor, @UploadedFile() file?: { buffer: Buffer }) { return this.files.save(me, file?.buffer); }

  @Get(':id') @AllowPending(...userRole.enumValues) @ApiProduces('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
  @Doc({ summary: 'Download a file', details: 'Files are private. A file that you may not see answers 404.', returns: String, errors: ['not_found'] })
  async get(@Me() me: Actor, @Param() { id }: IdParam, @Res({ passthrough: true }) res: Response) {
    const { file, stream } = await this.files.open(me, id);
    res.set({ 'Content-Type': file.mimeType, 'Content-Length': String(file.sizeBytes), 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff' });
    return new StreamableFile(stream);
  }
}
