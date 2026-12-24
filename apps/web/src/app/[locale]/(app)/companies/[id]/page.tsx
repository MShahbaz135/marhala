import { CompanyPage } from '@/features/staff/companies';
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <CompanyPage id={(await params).id} />; }
