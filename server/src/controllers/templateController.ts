import { Router } from 'express';
import {
  InvalidInputError,
  registerDelete,
  registerGet,
  registerPost,
  registerPut,
  registerRoute,
} from '../routing';
import { PowerPointExportService } from '../services/PowerPointExportService';
import { TemplateService } from '../services/TemplateService';
import { validateAnswerType, validateInt, validateString } from '../validators';
import {
  QuestionTemplateRequest,
  QuizTemplateRequest,
  RoundTemplateRequest,
} from 'shared/requests';

const BIG_TEXT_MAX_LENGTH = 2000;

export const initTemplateControllers = (router: Router) => {
  const templateService = new TemplateService();

  registerGet(
    router,
    '/api/template/all/quiz',
    async function getQuizTemplateList(_, __, context) {
      const quizTemplates =
        await templateService.findAllQuizTemplatesByAccountId(context.userId);

      return quizTemplates.map(t => t.getResponseJson());
    }
  );

  registerGet(
    router,
    '/api/template/all/round/:id',
    async function getRoundTemplateList(params, _, context) {
      const roundTemplates =
        await templateService.findAllRoundTemplatesByQuizTemplateId(
          params.id,
          context.userId
        );
      return roundTemplates?.map(t => t.getResponseJson());
    }
  );

  registerGet(
    router,
    '/api/template/all/question/:id',
    async function getQuestionTemplateList(params, _, context) {
      const questionTemplates =
        await templateService.findAllQuestionTemplatesByRoundTemplateId(
          params.id,
          context.userId
        );
      return questionTemplates?.map(t => t.getResponseJson());
    }
  );

  registerPost(
    router,
    '/api/template/quiz',
    async function createQuizTemplate(_, body: QuizTemplateRequest, context) {
      const { name, notes, allowStaticRender } = body;
      if (!validateString(name)) {
        throw new InvalidInputError('Not a valid name.');
      }
      if (notes && !validateString(notes, 0, BIG_TEXT_MAX_LENGTH)) {
        throw new InvalidInputError('Not valid notes.');
      }
      const quizTemplate = await templateService.createQuizTemplate(
        {
          name,
          notes,
          allowStaticRender,
        },
        context
      );
      if (!quizTemplate) {
        return;
      }

      return quizTemplate.getResponseJson();
    }
  );

  registerGet(
    router,
    '/api/template/quiz/:id',
    async function getQuizTemplate(params, _, context) {
      const quizTemplate = await templateService.findQuizById(params.id, {
        accountId: context.userId,
      });
      return quizTemplate?.getResponseJson();
    }
  );

  registerPut(
    router,
    '/api/template/quiz/:id',
    async function updateQuizTemplate(
      params,
      body: QuizTemplateRequest,
      context
    ) {
      const { name, notes, allowStaticRender } = body;
      if (!validateString(name)) {
        throw new InvalidInputError('Not a valid name.');
      }
      if (notes && !validateString(notes, 0, BIG_TEXT_MAX_LENGTH)) {
        throw new InvalidInputError('Not valid notes.');
      }

      const quizTemplate = await templateService.updateQuizTemplate({
        id: params.id,
        name,
        notes,
        allowStaticRender: Boolean(allowStaticRender),
        accountId: context.userId,
      });
      if (!quizTemplate) {
        return;
      }

      return quizTemplate.getResponseJson();
    }
  );

  registerPut(
    router,
    '/api/template/quiz/:id/reorder',
    async function updateQuizTemplateRoundOrder(
      params,
      body: { roundOrder: string[] },
      context
    ) {
      const { roundOrder } = body;

      const quizTemplate = await templateService.reorderRoundsInQuiz({
        id: params.id,
        newOrder: roundOrder,
        accountId: context.userId,
      });
      if (!quizTemplate) {
        return;
      }

      return quizTemplate.getResponseJson();
    }
  );

  registerDelete(
    router,
    '/api/template/quiz/:id',
    async function deleteQuizTemplate(params, _, context) {
      const quizTemplate = await templateService.deleteQuizTemplate({
        id: params.id,
        accountId: context.userId,
      });

      if (!quizTemplate) {
        return;
      }

      return quizTemplate.getResponseJson();
    }
  );

  registerPost(
    router,
    '/api/template/round',
    async function createRoundTemplate(_, body: RoundTemplateRequest, context) {
      const { title, description, quizTemplateId, notes, jokerDisabled } = body;
      if (!validateString(quizTemplateId)) {
        throw new InvalidInputError('Not a valid quizTemplateId.');
      }
      if (!validateString(title)) {
        throw new InvalidInputError('Not a valid title.');
      }
      if (!validateString(description ?? '', 0, BIG_TEXT_MAX_LENGTH)) {
        throw new InvalidInputError('Not a valid description.');
      }
      if (notes && !validateString(notes, 0, BIG_TEXT_MAX_LENGTH)) {
        throw new InvalidInputError('Not valid notes.');
      }

      const roundTemplate = await templateService.createRoundTemplate({
        quizTemplateId,
        title,
        description,
        notes,
        jokerDisabled,
        accountId: context.userId,
      });
      if (!roundTemplate) {
        return;
      }

      return roundTemplate.getResponseJson();
    }
  );

  registerRoute(
    router,
    'get',
    '/api/template/round/all',
    async function searchAllRoundTemplates(params, _, context) {
      const templates = await templateService.findAllRoundTemplatesByAccountId(
        context.userId
      );

      return templates;
    },
    true
  );

  registerGet(
    router,
    '/api/template/round/:id',
    async function getRoundTemplate(params, _, context) {
      const roundTemplate = await templateService.findRoundById(
        params.id,
        context.userId
      );
      return roundTemplate?.getResponseJson();
    }
  );

  registerPut(
    router,
    '/api/template/round/:id',
    async function updateRoundTemplate(
      params,
      body: {
        title: string;
        description: string;
        notes?: string;
        jokerDisabled?: boolean;
      },
      context
    ) {
      const { title, description, notes, jokerDisabled } = body;
      if (!validateString(title)) {
        throw new InvalidInputError('Not a valid title.');
      }
      if (description && !validateString(description, 0, BIG_TEXT_MAX_LENGTH)) {
        throw new InvalidInputError('Not a valid description.');
      }
      if (notes && !validateString(notes, 0, BIG_TEXT_MAX_LENGTH)) {
        throw new InvalidInputError('Not valid notes.');
      }

      const roundTemplate = await templateService.updateRoundTemplate({
        roundTemplateId: params.id,
        title,
        description,
        notes,
        jokerDisabled,
        accountId: context.userId,
      });
      if (!roundTemplate) {
        return;
      }

      return roundTemplate.getResponseJson();
    }
  );

  registerPut(
    router,
    '/api/template/round/:id/reorder',
    async function updateRoundTemplateQuizOrder(
      params,
      body: { questionOrder: string[] },
      context
    ) {
      const { questionOrder } = body;

      const roundTemplate = await templateService.reorderQuestionsInRound({
        id: params.id,
        newOrder: questionOrder,
        accountId: context.userId,
      });
      if (!roundTemplate) {
        return;
      }

      return roundTemplate.getResponseJson();
    }
  );

  registerDelete(
    router,
    '/api/template/round/:roundId',
    async function deleteRoundTemplate(params, _, context) {
      const roundTemplate = await templateService.deleteRoundTemplate({
        roundId: params.roundId,
        accountId: context.userId,
      });

      if (!roundTemplate) {
        return;
      }

      return roundTemplate.getResponseJson();
    }
  );

  registerPost(
    router,
    '/api/template/question',
    async function createQuestionTemplate(
      _,
      body: QuestionTemplateRequest,
      context
    ) {
      const {
        roundTemplateId,
        text,
        answers,
        answerType,
        orderMatters,
        notes,
        isBonus,
        imageLink,
      } = body;
      if (!validateString(roundTemplateId)) {
        throw new InvalidInputError('Not valid roundTemplateId.');
      }
      if (!validateString(text, 0, BIG_TEXT_MAX_LENGTH)) {
        throw new InvalidInputError('Not valid text.');
      }
      if (!validateString(answers, 0, BIG_TEXT_MAX_LENGTH)) {
        throw new InvalidInputError('Not valid answers.');
      }
      if (!validateAnswerType(answerType)) {
        throw new InvalidInputError('Not valid answerType.');
      }
      if (notes && !validateString(notes, 0, BIG_TEXT_MAX_LENGTH)) {
        throw new InvalidInputError('Not valid notes.');
      }
      if (imageLink && !validateString(imageLink, 0, 5e6)) {
        throw new InvalidInputError('Not valid imageLink. ' + imageLink.length);
      }

      const questionTemplate = await templateService.createQuestionTemplate({
        roundTemplateId,
        text,
        answers,
        answerType,
        orderMatters,
        notes,
        isBonus,
        imageLink,
        accountId: context.userId,
      });
      if (!questionTemplate) {
        return;
      }

      return questionTemplate.getResponseJson();
    }
  );

  registerGet(
    router,
    '/api/template/question/:id',
    async function getQuestionTemplate(params, _, context) {
      const questionTemplate = await templateService.findQuestionById(
        params.id,
        context.userId
      );
      return questionTemplate?.getResponseJson();
    }
  );

  registerPut(
    router,
    '/api/template/question/:questionId',
    async function updateQuestionTemplate(
      params,
      body: QuestionTemplateRequest,
      context
    ) {
      const {
        text,
        answers,
        answerType,
        orderMatters,
        imageLink,
        isBonus,
        notes,
      } = body;
      if (!validateString(text, 0, BIG_TEXT_MAX_LENGTH)) {
        throw new InvalidInputError('Not valid text.');
      }
      if (!validateString(answers, 0, BIG_TEXT_MAX_LENGTH)) {
        throw new InvalidInputError('Not valid answers.');
      }
      if (!validateAnswerType(answerType)) {
        throw new InvalidInputError('Not valid answerType.');
      }
      if (notes && !validateString(notes, 0, BIG_TEXT_MAX_LENGTH)) {
        throw new InvalidInputError('Not valid notes.');
      }
      if (imageLink && !validateString(imageLink, 0, 5e6)) {
        throw new InvalidInputError('Not valid imageLink.');
      }

      const questionTemplate = await templateService.updateQuestionTemplate({
        questionTemplateId: params.questionId,
        text,
        answers,
        answerType,
        imageLink,
        orderMatters,
        isBonus,
        notes,
        accountId: context.userId,
      });
      if (!questionTemplate) {
        return;
      }

      return questionTemplate.getResponseJson();
    }
  );

  registerDelete(
    router,
    '/api/template/question/:id',
    async function deleteRoundTemplate(params, _, context) {
      const questionTemplate = await templateService.deleteQuestionTemplate({
        questionTemplateId: params.id,
        accountId: context.userId,
      });

      if (!questionTemplate) {
        return;
      }

      return questionTemplate.getResponseJson();
    }
  );

  registerPost(
    router,
    '/api/template/question/:questionTemplateId/duplicate',
    async function duplicateQuestionTemplateController(
      params: {
        questionTemplateId: string;
      },
      _,
      context
    ) {
      const questionTemplate = await templateService.duplicateQuestionTemplate({
        questionTemplateId: params.questionTemplateId,
        accountId: context.userId,
      });

      return questionTemplate?.getResponseJson();
    }
  );

  // PowerPoint export - must be before the generic :format route
  router.get(
    '/api/template/export/quiz/:quizTemplateId/pptx',
    async (req, res) => {
      try {
        const { quizTemplateId } = req.params;
        const accountId = (req as any).userId;
        const pptxService = new PowerPointExportService();
        const buffer = await pptxService.exportQuizToPowerPoint(
          quizTemplateId,
          accountId
        );
        const quizTemplate = await templateService.findQuizById(quizTemplateId, {
          accountId,
        });
        const safeName = (quizTemplate?.name || 'quiz')
          .replace(/[^a-zA-Z0-9-_]/g, '-')
          .toLowerCase();
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation'
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${safeName}.pptx"`
        );
        res.send(buffer);
      } catch (e) {
        res.status(500).send(JSON.stringify({ message: (e as Error).message }));
      }
    }
  );

  registerRoute(
    router,
    'get',
    '/api/template/export/quiz/:quizTemplateId/:format',
    async function exportQuizTemplate(params, _, context) {
      const format = (params.format as 'html' | 'json') || 'html';
      const str = await templateService.exportQuizTemplate({
        quizTemplateId: params.quizTemplateId,
        format,
        accountId: context.userId,
      });

      if (context.res) {
        if (format === 'html') {
          context.res.setHeader('Content-Type', 'text/plain');
          context.res.setHeader(
            'Content-Disposition',
            `attachment; filename=quiz.html`
          );
        } else if (format === 'json') {
          context.res.setHeader('Content-Type', 'application/json');
          context.res.setHeader(
            'Content-Disposition',
            `attachment; filename=quiz.json`
          );
        }
      }

      return str;
    },
    true
  );

  registerRoute(
    router,
    'get',
    '/api/template/export/round/:roundTemplateId',
    async function exportRoundTemplate(params, _, context) {
      const roundTemplate = await templateService.findRoundById(
        params.roundTemplateId,
        context.userId
      );
      const json = roundTemplate?.getResponseJson();
      if (json) {
        delete (json as any).quizTemplate;
      }
      if (context.res) {
        context.res.setHeader('Content-Type', 'application/json');
        context.res.setHeader(
          'Content-Disposition',
          `attachment; filename=round-${roundTemplate?.title
            ?.replace(/\s/g, '-')
            .toLowerCase()}.json`
        );
      }

      return json;
    }
  );
};
