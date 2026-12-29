import Link from 'next/link';
export default function TermsPage() {
  return <main className="legal-page container">
    <span className="eyebrow">Condições de compra</span><h1>Termos de uso</h1>
    <p className="muted-note">Atualização: 28 de dezembro de 2026. Identificação do fornecedor: [preencher razão social/nome, CNPJ/CPF, endereço e contato antes de publicar].</p>
    <section><h2>1. Catálogo e disponibilidade</h2><p>Os produtos publicados apresentam descrição, preço em reais, prévias e condições disponíveis no momento da compra. A prévia é demonstrativa e não substitui a descrição do conteúdo entregue. O preço exibido no servidor no momento da criação do pedido é o preço válido e fica registrado no pedido.</p></section>
    <section><h2>2. Conta e segurança</h2><p>O login Google é solicitado ao comprar ou consultar compras. A aplicação pode exigir TOTP para gerar pagamento e exige MFA para a área administrativa. Mantenha suas credenciais privadas e avise o suporte em caso de uso indevido.</p></section>
    <section><h2>3. Pagamentos e análise</h2><p>O pagamento Pix deve corresponder exatamente ao valor e aos dados apresentados. O comprovante enviado é apenas evidência e não confirma automaticamente o pagamento. Sem provedor Pix automático homologado, a equipe verifica o crédito no extrato. Pagamentos recebidos após expiração podem passar por revisão manual.</p></section>
    <section><h2>4. Entrega</h2><p>Após a confirmação do pagamento, o arquivo fica disponível em Minhas compras por link assinado de curta duração. Quando o WhatsApp estiver vinculado, a entrega pelo bot pode ocorrer também por mensagem. A indisponibilidade do bot não impede a consulta e o download pelo site, desde que o pagamento esteja confirmado e o produto esteja disponível.</p></section>
    <section><h2>5. Uso dos produtos</h2><p>O cliente deve respeitar a legislação aplicável, direitos de terceiros, termos das plataformas e licenças de software. Não é concedido direito de revenda, redistribuição ou sublicenciamento salvo quando expressamente indicado na página do produto ou em contrato separado.</p></section>
    <section><h2>6. Suporte</h2><p>Para suporte, utilize o WhatsApp informado no checkout ou o canal de contato publicado pelo fornecedor. Informe o código do pedido; nunca envie senha, token de autenticação ou código de recuperação.</p></section>
    <section><h2>7. Cancelamento, reembolso e arrependimento</h2><p>As regras de cancelamento e reembolso estão descritas na <Link href="/reembolso">Política de reembolso</Link>. Os direitos legais do consumidor, incluindo o direito de arrependimento previsto no art. 49 do Código de Defesa do Consumidor quando aplicável, são preservados. Não se pretende excluir direitos obrigatórios por se tratar de conteúdo digital.</p></section>
    <section><h2>8. Alterações e contato</h2><p>Alterações relevantes serão refletidas nesta página. Fornecedor: [identificação e contato].</p></section>
  </main>;
}
