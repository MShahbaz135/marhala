import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Actor, Allow, AllowPending, CARRIER, Me, mustEdit, Needs, OnBehalf, SHIPPER, STAFF } from '../common/access';
import { AuthService } from '../auth/auth.service';
import { NewCompany } from '../auth/new-company';
import { Doc } from '../common/docs';
import { email, IdParam, isoDate, name, OkDto, pageOf, pageQuery, phone, time, toPage, uuid } from '../common/dto';
import { companyKind, companyStatus, userRole } from '../db/schema';
import { CompaniesService } from './companies';

const search = z.string().trim().max(100).optional();
const role = z.enum(['admin', 'member']);
const documentKind = z.enum(['commercial_registration', 'tax_certificate', 'transport_licence', 'other']);

const company = z.object({
  id: uuid, kind: z.enum(companyKind.enumValues), nameEn: z.string(), nameAr: z.string(), crNumber: z.string(), taxNumber: z.string().nullable(), cityId: z.int().nullable(),
  phone: z.string(), email: z.string(), status: z.enum(companyStatus.enumValues), rejectionReason: z.string().nullable(), createdAt: time,
});
const document = z.object({ id: uuid, kind: z.string(), fileId: uuid, expiresOn: z.string().nullable(), createdAt: time });
const member = z.object({ id: uuid, fullName: z.string(), phone: z.string(), email: z.string().nullable(), role: z.enum(userRole.enumValues), locale: z.string(), isActive: z.boolean(), createdAt: time });
const carrier = z.object({ id: uuid, nameEn: z.string(), nameAr: z.string(), cityId: z.int().nullable() });

class CompanyDto extends createZodDto(company) {}
class CompanyDetailDto extends createZodDto(company.extend({ documents: z.array(document) })) {}
class CompanyPageDto extends createZodDto(pageOf(company)) {}
class CompanyQuery extends createZodDto(pageQuery.extend({ cursor: uuid.optional(), search, kind: z.enum(companyKind.enumValues).optional(), status: z.enum(companyStatus.enumValues).optional() })) {}
class CompanyEditDto extends createZodDto(z.object({
  nameEn: name, nameAr: name, crNumber: z.string().regex(/^\d{10}$/, 'Ten digits').describe('Only until the company is approved'), phone, email, taxNumber: z.string().regex(/^3\d{13}3$/, 'Fifteen digits, starting and ending with 3'), cityId: z.int().positive(),
}).partial()) {}
class NewCompanyDto extends createZodDto(NewCompany) {}
class CompanyChoicePageDto extends createZodDto(pageOf(carrier.extend({ kind: z.enum(companyKind.enumValues) }))) {}
class CompanyChoiceQuery extends createZodDto(pageQuery.extend({ cursor: uuid.optional(), search, kind: z.enum(companyKind.enumValues).optional(), id: uuid.optional() })) {}
class RejectDto extends createZodDto(z.object({ reason: z.string().trim().min(5).max(300) })) {}
class NewDocumentDto extends createZodDto(z.object({ kind: documentKind, fileId: uuid, expiresOn: isoDate.optional() })) {}
class DocumentDto extends createZodDto(document) {}
class NewMemberDto extends createZodDto(z.object({ fullName: name, phone, email, password: z.string().min(10, 'Use at least 10 characters').max(200), role, locale: z.enum(['en', 'ar']).default('en') })) {}
class MemberEditDto extends createZodDto(z.object({ isActive: z.boolean(), role }).partial()) {}
class MemberDto extends createZodDto(member) {}
class MemberListDto extends createZodDto(z.object({ items: z.array(member) })) {}
class DocumentParam extends createZodDto(z.object({ id: uuid, documentId: uuid })) {}
class MemberParams extends createZodDto(z.object({ id: uuid, userId: uuid })) {}
class CarrierPageDto extends createZodDto(pageOf(carrier)) {}
class CarrierListDto extends createZodDto(z.object({ items: z.array(carrier) })) {}
class CarrierQuery extends createZodDto(pageQuery.extend({ cursor: uuid.optional(), search })) {}

type CompanyRow = z.input<typeof company> | Awaited<ReturnType<CompaniesService['list']>>[number];
// Fields are picked one by one, so a new database column is never shown by mistake.
const view = (c: CompanyRow) => ({
  id: c.id, kind: c.kind, nameEn: c.nameEn, nameAr: c.nameAr, crNumber: c.crNumber, taxNumber: c.taxNumber, cityId: c.cityId,
  phone: c.phone, email: c.email, status: c.status, rejectionReason: c.rejectionReason, createdAt: c.createdAt,
});
type DocumentRow = Awaited<ReturnType<CompaniesService['addDocument']>>;
const viewDocument = (d: DocumentRow) => ({ id: d.id, kind: d.kind, fileId: d.fileId, expiresOn: d.expiresOn, createdAt: d.createdAt });
type UserRow = Awaited<ReturnType<CompaniesService['addMember']>>;
const viewMember = (u: UserRow) => ({ id: u.id, fullName: u.fullName, phone: u.phone, email: u.email, role: u.role, locale: u.locale, isActive: u.isActive, createdAt: u.createdAt });
const viewCarrier = (c: Awaited<ReturnType<CompaniesService['carriers']>>[number]) => ({ id: c.id, nameEn: c.nameEn, nameAr: c.nameAr, cityId: c.cityId });

const ADMINS = ['shipper_admin', 'carrier_admin'] as const;

@ApiTags('Companies')
@Controller()
export class CompaniesController {
  constructor(private companies: CompaniesService, private auth: AuthService) {}

  @Get('companies') @Allow(...STAFF) @Needs('companies:read')
  @Doc({ summary: 'All companies', details: 'Newest first. `search` looks in both names and the CR number.', returns: CompanyPageDto, errors: ['validation'] })
  async list(@Query() q: CompanyQuery) { return toPage(await this.companies.list(q), q.limit, (c) => c.id, view); }

  @Post('companies') @Allow(...STAFF) @Needs('companies:write')
  @Doc({ summary: 'Add a shipper or carrier with its first person', details: 'For staff. The company is approved at once.', returns: CompanyDto, status: 201, errors: ['validation', 'already_exists'] })
  async add(@Me() me: Actor, @Body() b: NewCompanyDto) { return view(await this.companies.get(me, (await this.auth.signUp(b, me)).companyId)); }

  @Get('company-choices') @Allow(...STAFF)
  @Doc({ summary: 'Approved companies to work for', details: 'Only names, so every staff person may use it.', returns: CompanyChoicePageDto, errors: ['validation'] })
  async choices(@Query() q: CompanyChoiceQuery) { return toPage(await this.companies.choices(q), q.limit, (c) => c.id, (c) => ({ ...viewCarrier(c), kind: c.kind })); }

  @Get('companies/:id') @AllowPending(...STAFF, ...SHIPPER, ...CARRIER) @Needs('companies:read')
  @Doc({ summary: 'One company with its documents', returns: CompanyDetailDto, errors: ['not_found'] })
  async get(@Me() me: Actor, @Param() { id }: IdParam) {
    const c = await this.companies.get(me, id);
    return { ...view(c), documents: c.documents.map(viewDocument) };
  }

  @Patch('companies/:id') @AllowPending(...ADMINS, ...STAFF) @Needs('companies:write')
  @Doc({ summary: 'Change a company', details: 'The kind never changes. After the approval only staff can change the CR number. A rejected company that edits its data waits for approval again.', returns: CompanyDto, errors: ['validation', 'not_found'] })
  async update(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: CompanyEditDto) { return view(await this.companies.update(me, id, b)); }

  @Post('companies/:id/approve') @Allow(...STAFF) @Needs('companies:write')
  @Doc({ summary: 'Approve a company', returns: CompanyDto, errors: ['not_found', 'wrong_step'] })
  async approve(@Me() me: Actor, @Param() { id }: IdParam) { return view(await this.companies.approve(me, id)); }

  @Post('companies/:id/reject') @Allow(...STAFF) @Needs('companies:delete')
  @Doc({ summary: 'Reject a company', details: 'The company cannot book or accept from this moment.', returns: CompanyDto, errors: ['validation', 'not_found', 'wrong_step'] })
  async reject(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: RejectDto) { return view(await this.companies.reject(me, id, b.reason)); }

  @Delete('companies/:id/documents/:documentId') @AllowPending(...ADMINS, ...STAFF) @Needs('companies:delete')
  @Doc({ summary: 'Remove a company document', returns: OkDto, errors: ['not_found'] })
  async removeDocument(@Me() me: Actor, @Param() p: DocumentParam) { await this.companies.removeDocument(me, p.id, p.documentId); return { ok: true }; }

  @Post('companies/:id/documents') @AllowPending(...ADMINS, ...STAFF) @Needs('companies:write')
  @Doc({ summary: 'Add a company document', details: 'Upload the file first with `POST /v1/files`.', returns: DocumentDto, status: 201, errors: ['validation', 'not_found'] })
  async addDocument(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: NewDocumentDto) { return viewDocument(await this.companies.addDocument(me, id, b)); }

  @Get('companies/:id/members') @Allow(...ADMINS, ...STAFF) @Needs('users:read')
  @Doc({ summary: 'People of my company', details: 'Drivers are listed under `/drivers`.', returns: MemberListDto, errors: ['not_found', 'company_not_approved'] })
  async members(@Me() me: Actor, @Param() { id }: IdParam) { return { items: (await this.companies.members(me, id)).map(viewMember) }; }

  @Post('companies/:id/members') @Allow(...ADMINS, ...STAFF) @Needs('users:write')
  @Doc({ summary: 'Add a person to my company', returns: MemberDto, status: 201, errors: ['validation', 'not_found', 'already_exists', 'company_not_approved'] })
  async addMember(@Me() me: Actor, @Param() { id }: IdParam, @Body() b: NewMemberDto) { return viewMember(await this.companies.addMember(me, id, b)); }

  @Patch('companies/:id/members/:userId') @Allow(...ADMINS, ...STAFF) @Needs('users:write', 'users:delete')
  @Doc({ summary: 'Block a person or change the role', details: 'You cannot change yourself. A blocked person is signed out at once.', returns: MemberDto, errors: ['validation', 'forbidden', 'not_found', 'company_not_approved'] })
  async updateMember(@Me() me: Actor, @Param() { id, userId }: MemberParams, @Body() b: MemberEditDto) { mustEdit(me, 'users', b); return viewMember(await this.companies.updateMember(me, id, userId, b)); }

  @Get('approved-carriers') @Allow(...SHIPPER, ...STAFF) @Needs('companies:read', 'bookings:write') @OnBehalf('shipper')
  @Doc({ summary: 'My approved carriers', returns: CarrierListDto, errors: ['company_not_approved'] })
  async approved(@Me() me: Actor) { return { items: (await this.companies.approved(me.companyId!)).map(viewCarrier) }; }

  @Put('approved-carriers/:id') @Allow(...SHIPPER, ...STAFF) @Needs('companies:write') @OnBehalf('shipper', { log: ['carriers_changed', 'company'] })
  @Doc({ summary: 'Add an approved carrier', details: 'Safe to repeat.', returns: OkDto, errors: ['not_found', 'company_not_approved'] })
  async addApproved(@Me() me: Actor, @Param() { id }: IdParam) { await this.companies.addApproved(me.companyId!, id); return { ok: true }; }

  @Delete('approved-carriers/:id') @Allow(...SHIPPER, ...STAFF) @Needs('companies:delete') @OnBehalf('shipper', { log: ['carriers_changed', 'company'] })
  @Doc({ summary: 'Remove an approved carrier', returns: OkDto, errors: ['not_found', 'company_not_approved'] })
  async removeApproved(@Me() me: Actor, @Param() { id }: IdParam) { await this.companies.removeApproved(me.companyId!, id); return { ok: true }; }

  @Get('carriers') @Allow(...SHIPPER, ...STAFF)
  @Doc({ summary: 'Approved carriers to choose from', returns: CarrierPageDto, errors: ['validation', 'company_not_approved'] })
  async carriers(@Query() q: CarrierQuery) { return toPage(await this.companies.carriers(q), q.limit, (c) => c.id, viewCarrier); }
}
