import { registerAcertoImportRoutes } from "./acerto-import-routes.js";
import type { Express, Request } from "express";
import { setupAuth, requireAuth } from "./auth";
import { writeAuditLog, type AuditEvent } from "./audit-log";
import { storage } from "./storage";
import { financialRepository } from "./repositories/financial.repository";
import { DividasService } from "./services/dividas.service";
import { ParcelasService } from "./services/parcelas.service";
import { ComprasCartaoService } from "./services/compras-cartao.service";
import { CartoesService } from "./services/cartoes.service";
import { FinancialService } from "./services/financial.service";
import { ImportsService } from "./services/imports.service";
import { PessoasService } from "./services/pessoas.service";
import { ServicosService } from "./services/servicos.service";
import { MetasService } from "./services/metas.service";
import { RendasService } from "./services/rendas.service";
import { PatrimoniosService } from "./services/patrimonios.service";
import { createDividasController } from "./controllers/dividas.controller";
import { createParcelasController } from "./controllers/parcelas.controller";
import { createCartoesController } from "./controllers/cartoes.controller";
import { createComprasCartaoController } from "./controllers/compras-cartao.controller";
import { createFinancialController } from "./controllers/financial.controller";
import { createImportsController } from "./controllers/imports.controller";
import { createPessoasController } from "./controllers/pessoas.controller";
import { createServicosController } from "./controllers/servicos.controller";
import { createMetasController } from "./controllers/metas.controller";
import { createRendasController } from "./controllers/rendas.controller";
import { createPatrimoniosController } from "./controllers/patrimonios.controller";
import { createPagamentosTimelineController } from "./controllers/pagamentos-timeline.controller";
import { createCloudBackupsController } from "./controllers/cloud-backups.controller";
import { createReportsController } from "./controllers/reports.controller";
import { createCompraAliasesController } from "./controllers/compra-aliases.controller";
import { createIconMatchRulesController } from "./controllers/icon-match-rules.controller";
import { createUserIconLibraryController } from "./controllers/user-icon-library.controller";
import { createOfficialIconsController } from "./controllers/official-icons.controller";
import { createCommunityProfilesController } from "./controllers/community-profiles.controller";
import { createFuturePurchaseSimulationsController } from "./controllers/future-purchase-simulations.controller";
import { createVacationPlansController } from "./controllers/vacation-plans.controller";
import { createCnpjDasController } from "./controllers/cnpj-das.controller";
import { getUserId } from "./controllers/controller-utils";
import { registerFinancialDomainRoutes } from "./routes/financial-domain.routes";
import { registerCoreDomainRoutes } from "./routes/core-domain.routes";
import { PagamentosTimelineService } from "./services/pagamentos-timeline.service";
import { CloudBackupsService } from "./services/cloud-backups.service";
import { ReportsService } from "./services/reports.service";
import { CompraAliasesService } from "./services/compra-aliases.service";
import { IconMatchRulesService } from "./services/icon-match-rules.service";
import { UserIconLibraryService } from "./services/user-icon-library.service";
import { OfficialIconLibraryService } from "./services/official-icons.service";
import { CommunityProfilesService } from "./services/community-profiles.service";
import { FuturePurchaseSimulationsService } from "./services/future-purchase-simulations.service";
import { VacationPlansService } from "./services/vacation-plans.service";
import { CnpjDasService } from "./services/cnpj-das.service";
import { db, pool } from "./db";
import { registerDebtGroupsRoutes } from "./debt-groups-routes";
import { registerDashboardShortcutsRoutes } from "./dashboard-shortcuts-routes";
import { BillingService } from "../serverless/services/billing.service";
import { calculateRemaining } from "../shared/subscription";
import { requirePremiumFeature } from "./subscription-access";
import { importRateLimit } from "./middleware/rate-limit";
import {
  BackupJsonParseError,
  parseBackupJsonImportEnvelope,
  parseBackupJsonImportRequest,
} from "../serverless/validators/backup-import.validators";
import { transformBackupForPersistence } from "../serverless/services/backup-import-transform.service";
import { persistTransformedBackupImport } from "../serverless/services/backup-import-persistence.service";
import { buildBackupRestorePreview, buildBackupRestoreSelectionPlan } from "../serverless/services/backup-restore-selection.service";
import { toErrorLog, writeTechnicalLog } from "./logger";

function auditRoute(
  req: Request,
  event: Omit<AuditEvent, "method" | "route">,
): void {
  writeAuditLog({
    ...event,
    method: req.method,
    route: req.path,
    requestId: req.requestId ?? null,
    requestIp: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
  });
}

function isBackupValidationError(error: unknown): error is Error {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();

  return (
    message.startsWith("registro invalido") ||
    message.startsWith("campo obrigatorio invalido") ||
    message.startsWith("campo invalido") ||
    message.startsWith("relacionamento invalido")
  );
}

export function registerRoutes(app: Express): void {
  setupAuth(app);
  registerAcertoImportRoutes(app, pool, requireAuth, importRateLimit);
  registerDashboardShortcutsRoutes(app, pool, requireAuth);
  registerDebtGroupsRoutes(app, pool, requireAuth);

  const dividasController = createDividasController(new DividasService(financialRepository));
  const parcelasController = createParcelasController(new ParcelasService(financialRepository));
  const cartoesController = createCartoesController(new CartoesService(financialRepository));
  const comprasCartaoController = createComprasCartaoController(new ComprasCartaoService(financialRepository));
  const financialController = createFinancialController(new FinancialService(financialRepository));
  const importsController = createImportsController(new ImportsService());

  const pessoasController = createPessoasController(new PessoasService(storage));
  const servicosController = createServicosController(new ServicosService(storage));
  const metasController = createMetasController(new MetasService(storage));
  const rendasController = createRendasController(new RendasService(storage));
  const patrimoniosController = createPatrimoniosController(new PatrimoniosService(storage));
  const pagamentosTimelineController = createPagamentosTimelineController(new PagamentosTimelineService(financialRepository));
  const cloudBackupsController = createCloudBackupsController(new CloudBackupsService());
  const reportsController = createReportsController(new ReportsService(financialRepository));
  const compraAliasesController = createCompraAliasesController(new CompraAliasesService(storage));
  const iconMatchRulesController = createIconMatchRulesController(new IconMatchRulesService());
  const userIconLibraryController = createUserIconLibraryController(new UserIconLibraryService());
  const officialIconsController = createOfficialIconsController(new OfficialIconLibraryService());
  const communityProfilesController = createCommunityProfilesController(new CommunityProfilesService());
  const futurePurchaseSimulationsController = createFuturePurchaseSimulationsController(new FuturePurchaseSimulationsService(storage));
  const vacationPlansController = createVacationPlansController(new VacationPlansService(storage));
  const cnpjDasController = createCnpjDasController(new CnpjDasService(db));
  const billingService = new BillingService();

  registerFinancialDomainRoutes(app, {
    dividasController,
    parcelasController,
    cartoesController,
    comprasCartaoController,
    financialController,
  });

  registerCoreDomainRoutes(app, {
    pessoasController,
    servicosController,
    metasController,
    rendasController,
    patrimoniosController,
  });

  app.get("/api/reports/overview", requireAuth, reportsController.overview);
  app.get("/api/simulador/compra-futura/simulacoes", requireAuth, futurePurchaseSimulationsController.list);
  app.post("/api/simulador/compra-futura/simulacoes", requireAuth, futurePurchaseSimulationsController.create);
  app.get("/api/simulador/compra-futura/simulacoes/:id", requireAuth, futurePurchaseSimulationsController.get);
  app.patch("/api/simulador/compra-futura/simulacoes/:id", requireAuth, futurePurchaseSimulationsController.update);
  app.delete("/api/simulador/compra-futura/simulacoes/:id", requireAuth, futurePurchaseSimulationsController.remove);
  app.get("/api/vacation-plans", requireAuth, vacationPlansController.list);
  app.post("/api/vacation-plans/batch", requireAuth, vacationPlansController.createBatch);
  app.post("/api/vacation-plans", requireAuth, vacationPlansController.create);
  app.delete("/api/vacation-plans/:id", requireAuth, vacationPlansController.remove);
  app.get("/api/cnpj-das", requireAuth, cnpjDasController.list);
  app.post("/api/cnpj-das/preview", requireAuth, cnpjDasController.preview);
  app.post("/api/cnpj-das", requireAuth, cnpjDasController.save);
  app.post("/api/cnpj-das/:id/recalculate", requireAuth, cnpjDasController.recalculate);
  app.get("/api/compra-aliases", requireAuth, compraAliasesController.list);
  app.post("/api/compra-aliases", requireAuth, compraAliasesController.create);
  app.delete("/api/compra-aliases/:id", requireAuth, compraAliasesController.remove);
  app.get("/api/icon-match-rules", requireAuth, iconMatchRulesController.list);
  app.post("/api/icon-match-rules", requireAuth, iconMatchRulesController.create);
  app.delete("/api/icon-match-rules/:id", requireAuth, iconMatchRulesController.remove);
  app.get("/api/user-icon-library", requireAuth, userIconLibraryController.list);
  app.post("/api/user-icon-library", requireAuth, userIconLibraryController.create);
  app.post("/api/user-icon-library/batch", requireAuth, userIconLibraryController.createBatch);
  app.patch("/api/user-icon-library/:id", requireAuth, userIconLibraryController.update);
  app.delete("/api/user-icon-library/:id", requireAuth, userIconLibraryController.remove);
  app.get("/api/community/profile", requireAuth, communityProfilesController.getOwnProfile);
  app.patch("/api/community/profile", requireAuth, communityProfilesController.updateOwnProfile);
  app.get("/api/community/creators/:publicCode", requireAuth, communityProfilesController.getCreatorProfile);
  app.get("/api/icons/official", requireAuth, officialIconsController.listOfficial);
  app.get("/api/icons/community", requireAuth, officialIconsController.listCommunity);
  app.get("/api/icons/packs", requireAuth, officialIconsController.listPacks);
  app.get("/api/icons/community/packs", requireAuth, officialIconsController.listCommunityPacks);
  app.get("/api/icons/community/packs/:id", requireAuth, officialIconsController.getCommunityPackDetails);
  app.post("/api/icons/community/publish", requireAuth, officialIconsController.publishCommunityIcon);
  app.post("/api/icons/community/packs", requireAuth, officialIconsController.createCommunityPack);
  app.post("/api/icons/community/:id/add-to-library", requireAuth, officialIconsController.addCommunityIconToLibrary);
  app.post("/api/icons/community/pack-items/:itemPublicCode/add-to-library", requireAuth, officialIconsController.addCommunityPackItemToLibrary);
  app.post("/api/icons/community/packs/:id/add-to-library", requireAuth, officialIconsController.addCommunityPackToLibrary);
  app.patch("/api/icons/community/packs/:id", requireAuth, officialIconsController.updateCommunityPack);
    app.patch("/api/icons/community/packs/:id/unpublish", requireAuth, officialIconsController.unpublishCommunityPack);
    app.patch("/api/icons/community/:id/unpublish", requireAuth, officialIconsController.unpublishCommunityIcon);
    app.post("/api/icons/official/:id/add-to-library", requireAuth, officialIconsController.addOfficialIconToLibrary);
    app.post("/api/icons/packs/:id/rating", requireAuth, officialIconsController.rateOfficialPack);
    app.post("/api/icons/packs/:id/add-to-library", requireAuth, officialIconsController.addOfficialPackToLibrary);
  app.post("/api/admin/icons/packs", requireAuth, officialIconsController.adminCreatePack);
  app.patch("/api/admin/icons/packs/:id", requireAuth, officialIconsController.adminUpdatePack);
  app.post("/api/admin/icons/official", requireAuth, officialIconsController.adminCreateOfficialIcon);
  app.patch("/api/admin/icons/official/:id", requireAuth, officialIconsController.adminUpdateOfficialIcon);
  app.get("/api/subscription/usage", requireAuth, async (req, res) => {
    const userId = getUserId(req);
    const access = await billingService.syncUserSubscriptionTier(userId, "subscription_usage_read");
    const [cartoes, pessoas, servicos, metas] = await Promise.all([
      storage.getCartoes(userId),
      storage.getPessoas(userId),
      storage.getServicos(userId),
      storage.getMetas(userId),
    ]);

    const usage = {
      cartoes: cartoes.length,
      pessoas: pessoas.length,
      servicos: servicos.length,
      metas: metas.length,
    };

    return res.json({
      subscriptionTier: access.effectiveTier,
      limits: access.limits,
      usage,
      remaining: {
        cartoes: calculateRemaining(access.limits.maxCartoes, usage.cartoes),
        pessoas: calculateRemaining(access.limits.maxPessoas, usage.pessoas),
        servicos: calculateRemaining(access.limits.maxServicos, usage.servicos),
        metas: calculateRemaining(access.limits.maxMetas, usage.metas),
      },
    });
  });
  app.get("/api/billing/status", requireAuth, async (req, res) => {
    const userId = getUserId(req);
    return res.json(await billingService.getStatus(userId));
  });

  app.get("/api/pessoas/:pessoaId/timeline-pagamentos", requireAuth, pagamentosTimelineController.listByPessoa);
  app.patch("/api/pagamentos/:sourceType/:sourceId/observacao", requireAuth, pagamentosTimelineController.updateObservacao);
  app.post("/api/pagamentos/:sourceType/:sourceId/comprovante", requireAuth, pagamentosTimelineController.uploadComprovante);
  app.get("/api/pagamentos/:sourceType/:sourceId/comprovante", requireAuth, pagamentosTimelineController.getComprovante);
  app.delete("/api/pagamentos/:sourceType/:sourceId/comprovante", requireAuth, pagamentosTimelineController.deleteComprovante);

  app.get("/api/imports/logs", importRateLimit, requireAuth, requirePremiumFeature("smartImport"), importsController.list);
  app.post("/api/imports/preview", importRateLimit, requireAuth, requirePremiumFeature("smartImport"), importsController.preview);
  app.post("/api/imports/confirm", importRateLimit, requireAuth, requirePremiumFeature("smartImport"), importsController.confirm);
  app.post("/api/imports/reconcile-purchase", importRateLimit, requireAuth, requirePremiumFeature("smartImport"), importsController.reconcile);
  app.post("/api/imports/:id/rollback", importRateLimit, requireAuth, requirePremiumFeature("smartImport"), importsController.rollback);
  app.post("/api/backups/cloud", importRateLimit, requireAuth, requirePremiumFeature("cloudBackup"), cloudBackupsController.createManual);
  app.get("/api/backups/cloud", requireAuth, requirePremiumFeature("cloudBackup"), cloudBackupsController.listByUser);
  app.get("/api/backups/cloud/:id/download", importRateLimit, requireAuth, requirePremiumFeature("cloudBackup"), cloudBackupsController.downloadById);
  app.post("/api/backups/cloud/:id/preview", importRateLimit, requireAuth, requirePremiumFeature("cloudBackup"), cloudBackupsController.previewById);
  app.post("/api/backups/cloud/:id/delete", importRateLimit, requireAuth, requirePremiumFeature("cloudBackup"), cloudBackupsController.deleteById);
  app.post("/api/backups/cloud/:id/restore", importRateLimit, requireAuth, requirePremiumFeature("cloudBackup"), cloudBackupsController.restoreById);
  app.post("/api/import/preview", importRateLimit, requireAuth, async (req, res) => {
    const currentUserId = (req.user as { id?: unknown } | undefined)?.id;

    if (typeof currentUserId !== "string" || currentUserId.trim() === "") {
      return res.status(401).json({ message: "Nao autenticado" });
    }

    try {
      const envelope = parseBackupJsonImportEnvelope(req.body);
      const preview = buildBackupRestorePreview({
        envelope,
      });

      writeTechnicalLog({
        event: "backup.restore.preview",
        source: "routes",
        level: "info",
        requestId: req.requestId,
        data: {
          userId: currentUserId,
          origin: "local_import_preview",
          modules: preview.modules.map((module) => ({
            key: module.key,
            count: module.count,
            foundInBackup: module.foundInBackup,
          })),
        },
      });

      return res.status(200).json(preview);
    } catch (error) {
      if (error instanceof BackupJsonParseError) {
        return res.status(400).json({ message: error.message, details: error.details ?? [] });
      }

      if (isBackupValidationError(error)) {
        return res.status(400).json({ message: error.message });
      }

      writeTechnicalLog({
        event: "backup.import.preview.failed",
        source: "routes",
        level: "error",
        requestId: req.requestId,
        data: {
          userId: currentUserId,
          error: toErrorLog(error),
        },
      });

      return res.status(500).json({
        message: "Falha ao analisar backup. Tente novamente em alguns instantes.",
      });
    }
  });
  app.post("/api/import", importRateLimit, requireAuth, async (req, res) => {
    const currentUserId = (req.user as { id?: unknown } | undefined)?.id;

    if (typeof currentUserId !== "string" || currentUserId.trim() === "") {
      return res.status(401).json({ message: "Nao autenticado" });
    }

    try {
      const request = parseBackupJsonImportRequest(req.body);
      const envelope = parseBackupJsonImportEnvelope(req.body);
      const plan = buildBackupRestoreSelectionPlan({
        mode: request.modo,
        modules: request.modules,
        envelope,
      });
      if (plan.errors.length > 0) {
        return res.status(400).json({ message: plan.errors[0] });
      }

      const transformed = transformBackupForPersistence(envelope.backup, currentUserId);
      const persisted = await persistTransformedBackupImport(transformed, {
        modo: request.modo,
        moduleActions: plan.effectiveActions,
        userId: currentUserId,
      });

      writeTechnicalLog({
        event: "backup.restore.applied",
        source: "routes",
        level: "info",
        requestId: req.requestId,
        data: {
          userId: currentUserId,
          origin: "local_import",
          mode: request.modo,
          modules: plan.effectiveActions,
          warnings: plan.warnings,
          counts: {
            pessoas: persisted.pessoasInseridas,
            cartoes: persisted.cartoesInseridos,
            dividas: persisted.dividasInseridas,
            compras: persisted.comprasInseridas,
            parcelasCompra: persisted.parcelasCompraInseridas,
            servicos: persisted.servicosInseridos,
            servicoPessoas: persisted.servicoPessoasInseridas,
            servicoPagamentos: persisted.servicoPagamentosInseridos,
            pessoaSaldoMovimentacoes: persisted.saldoMovimentacoesInseridas,
            metas: persisted.metasInseridas,
          },
        },
      });

      return res.status(201).json({
        modoImportacao: request.modo,
        modulosAplicados: plan.effectiveActions,
        avisos: plan.warnings,
        pessoasImportadas: persisted.pessoasInseridas,
        cartoesImportados: persisted.cartoesInseridos,
        dividasImportadas: persisted.dividasInseridas,
        comprasImportadas: persisted.comprasInseridas,
        servicosImportados: persisted.servicosInseridos,
        servicoPessoasImportados: persisted.servicoPessoasInseridas,
        servicoPagamentosImportados: persisted.servicoPagamentosInseridos,
        saldoMovimentacoesImportadas: persisted.saldoMovimentacoesInseridas,
        metasImportadas: persisted.metasInseridas,
      });
    } catch (error) {
      if (error instanceof BackupJsonParseError) {
        return res.status(400).json({ message: error.message, details: error.details ?? [] });
      }

      if (isBackupValidationError(error)) {
        return res.status(400).json({ message: error.message });
      }

      writeTechnicalLog({
        event: "backup.import.failed",
        source: "routes",
        level: "error",
        requestId: req.requestId,
        data: {
          userId: currentUserId,
          error: toErrorLog(error),
        },
      });

      return res.status(500).json({
        message: "Falha ao importar backup. Tente novamente em alguns instantes.",
      });
    }
  });

  app.post(
    "/api/importar-texto",
    importRateLimit,
    requireAuth,
    requirePremiumFeature("smartImport"),
    (req, res) => {
      const userId = (req.user as { id?: unknown } | undefined)?.id;
      auditRoute(req, {
        action: "import",
        status: "failure",
        domain: "importar_texto_legacy",
        userId: typeof userId === "string" ? userId : null,
        details: { reason: "endpoint_deprecated" },
      });
      return res.status(410).json({
        message: "Endpoint legado descontinuado. Use /api/imports/preview e /api/imports/confirm.",
      });
    },
  );

}
