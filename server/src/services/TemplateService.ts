import { randomUUID } from 'crypto';
import { InvalidInputError, RouteContext } from '../routing';
import { QuizTemplate } from '../models/QuizTemplate';
import { QuestionTemplate } from '../models/QuestionTemplate';
import { RoundTemplate } from '../models/RoundTemplate';
import { Account } from '../models/Account';
import {
  AnswerBoxType,
  QuestionTemplateResponse,
  RoundTemplateResponse,
  getNumAnswers,
  getNumRadioBoxes,
} from 'shared/responses';
import logger from '../logger';
import { Includeable } from 'sequelize';
import fs from 'fs';
import path from 'path';
import { replaceInTemplate } from '../utils/templateUtils';

function linkify(text) {
  const urlRegex =
    /(\b(https?|ftp|file):\/\/[-A-Z0-9+&@#/%?=~_|!:,.;]*[-A-Z0-9+&@#/%=~_|])/gi;
  return text.replace(urlRegex, function (url) {
    return '<a href="' + url + '">' + url + '</a>';
  });
}

export class TemplateService {
  htmlExportFooter = '';
  htmlExportQuestion = '';
  htmlExportRound = '';
  constructor() {
    this.htmlExportFooter = fs
      .readFileSync(
        path.resolve(__dirname, '../templates/html-export-footer.html')
      )
      .toString();
    this.htmlExportQuestion = fs
      .readFileSync(
        path.resolve(__dirname, '../templates/html-export-question.html')
      )
      .toString();
    this.htmlExportRound = fs
      .readFileSync(
        path.resolve(__dirname, '../templates/html-export-round.html')
      )
      .toString();
  }

  async findAllQuizTemplatesByAccountId(accountId: string) {
    const account = await Account.findByPk(accountId, {
      include: [{ model: QuizTemplate, as: 'quizTemplates' }],
      order: [
        [{ model: QuizTemplate, as: 'quizTemplates' }, 'updatedOn', 'DESC'],
      ],
    });

    return account?.quizTemplates ?? ([] as QuizTemplate[]);

    // return (
    //   account?.quizTemplates?.sort((a, b) => {
    //     return a.updatedAt < b.updatedAt ? -1 : 1;
    //   }) ?? ([] as QuizTemplate[])
    // );
  }

  async findAllRoundTemplatesByQuizTemplateId(
    quizTemplateId: string,
    accountId?: string
  ) {
    const quizTemplate = await QuizTemplate.findByPk(quizTemplateId, {
      include: [RoundTemplate],
    });

    const ret: RoundTemplate[] = [];

    if (!quizTemplate || (accountId && quizTemplate.accountId !== accountId)) {
      return undefined;
    }

    const roundOrder = JSON.parse(quizTemplate.roundOrder);

    for (const roundId of roundOrder) {
      const r = quizTemplate.rounds.find(r => r.id === roundId);
      if (!r) {
        throw new Error(
          `Detected invalid round order on quizTemplateId=${quizTemplateId}: roundTemplateId=${roundId} is in the roundOrder but not fetched from db.`
        );
      }
      ret.push(r);
    }

    return ret;
  }

  async findAllRoundTemplatesByAccountId(accountId: string) {
    const account = await Account.findByPk(accountId, {
      include: [
        {
          model: QuizTemplate,
          as: 'quizTemplates',
          include: [RoundTemplate],
        },
      ],
    });

    const ret: RoundTemplateResponse[] = [];

    if (!account) {
      return undefined;
    }

    for (const quizTemplate of account.quizTemplates) {
      for (const round of quizTemplate.rounds) {
        // round.quizTemplateName = quizTemplate.name;
        ret.push({
          ...round.getResponseJson(),
          quizTemplateName: quizTemplate.name,
        });
      }
    }

    return ret.sort((a, b) => {
      return (a.updatedAt ?? '' < (b.updatedAt ?? '')) ? -1 : 1;
    });
  }

  async findAllQuestionTemplatesByRoundTemplateId(
    roundTemplateId: string,
    accountId?: string
  ) {
    const roundTemplate = await RoundTemplate.findByPk(roundTemplateId, {
      include: [QuestionTemplate, QuizTemplate],
    });

    const ret: QuestionTemplate[] = [];

    if (
      !roundTemplate ||
      (accountId && roundTemplate.quizTemplate?.accountId !== accountId)
    ) {
      return undefined;
    }

    const questionOrder = JSON.parse(roundTemplate.questionOrder);

    for (const questionId of questionOrder) {
      const q = roundTemplate.questions.find(q => q.id === questionId);
      if (!q) {
        throw new Error(
          `Detected invalid question order on roundTemplateId=${roundTemplateId}: questionTemplateId=${questionId} is in the questionOrder but not fetched from db.`
        );
      }
      ret.push(q);
    }

    return ret;
  }

  async findQuizById(
    quizId: string,
    args?: {
      includeAll?: boolean;
      accountId?: string;
    }
  ) {
    const includes = [
      { model: RoundTemplate, include: [] as Includeable[] },
      { model: Account, include: [] as Includeable[] },
    ];
    if (args?.includeAll) {
      includes[0].include.push(QuestionTemplate);
    }
    const quiz = await QuizTemplate.findByPk(quizId, {
      include: includes,
    });
    if (!quiz || (args?.accountId && quiz.accountId !== args.accountId)) {
      return undefined;
    }
    return quiz;
  }

  async findRoundsByQuizId(quizId: string) {
    const quiz = await QuizTemplate.findByPk(quizId, {
      include: [RoundTemplate],
    });
    return quiz?.rounds ?? [];
  }

  async findRoundById(roundId: string, accountId?: string) {
    const roundTemplate = await RoundTemplate.findByPk(roundId, {
      include: [QuestionTemplate, QuizTemplate],
    });
    if (
      !roundTemplate ||
      (accountId && roundTemplate.quizTemplate?.accountId !== accountId)
    ) {
      return undefined;
    }
    return roundTemplate;
  }

  async findQuestionsByRoundId(roundId: string, accountId?: string) {
    const round = await RoundTemplate.findByPk(roundId, {
      include: [QuestionTemplate, QuizTemplate],
    });
    if (!round || (accountId && round.quizTemplate?.accountId !== accountId)) {
      return [];
    }

    return round.questions ?? [];
  }

  async findQuestionById(questionId: string, accountId?: string) {
    const questionTemplate = await QuestionTemplate.findByPk(questionId, {
      include: [{ model: RoundTemplate, include: [QuizTemplate] }],
    });
    if (
      !questionTemplate ||
      (accountId &&
        questionTemplate.roundTemplate?.quizTemplate?.accountId !== accountId)
    ) {
      return undefined;
    }
    return questionTemplate;
  }

  async createQuizTemplate(
    params: { name: string; notes?: string; allowStaticRender?: boolean },
    context: RouteContext
  ) {
    const quizTemplate = new QuizTemplate({
      id: randomUUID(),
      accountId: context.userId,
      numRounds: 99,
      name: params.name,
      roundOrder: '[]',
      notes: params.notes ?? '',
      isJoker: false,
      allowStaticRender: params.allowStaticRender ?? false,
    });
    return quizTemplate.save();
  }

  async updateQuizTemplate(params: {
    id: string;
    name: string;
    allowStaticRender: boolean;
    notes?: string;
    accountId?: string;
  }) {
    const quizTemplate = await this.findQuizById(params.id, {
      accountId: params.accountId,
    });

    if (!quizTemplate) {
      return;
    }

    quizTemplate.name = params.name;
    quizTemplate.numRounds = 99;
    quizTemplate.notes = params.notes ?? '';
    quizTemplate.allowStaticRender = params.allowStaticRender;
    return quizTemplate.save();
  }

  async deleteQuizTemplate(params: { id: string; accountId?: string }) {
    const quizTemplate = await this.findQuizById(params.id, {
      accountId: params.accountId,
    });

    if (!quizTemplate) {
      return;
    }

    await quizTemplate.destroy();
    return quizTemplate;
  }

  async reorderRoundsInQuiz(params: {
    id: string;
    newOrder: string[];
    accountId?: string;
  }) {
    const quizTemplate = await this.findQuizById(params.id, {
      accountId: params.accountId,
    });

    if (!quizTemplate) {
      return;
    }

    const roundOrder = JSON.parse(quizTemplate.roundOrder);
    for (const id of params.newOrder) {
      if (!roundOrder.includes(id)) {
        throw new InvalidInputError(
          'Cannot reorder rounds: Round id is extraneous: ' + id
        );
      }
    }
    for (const id of roundOrder) {
      if (!params.newOrder.includes(id)) {
        throw new InvalidInputError(
          'Cannot reorder rounds: Round id was omitted: ' + id
        );
      }
    }

    quizTemplate.roundOrder = JSON.stringify(params.newOrder);
    logger.info('reorder rounds to', quizTemplate.roundOrder);
    return quizTemplate.save();
  }

  async createRoundTemplate(params: {
    quizTemplateId: string;
    title: string;
    description?: string;
    notes?: string;
    jokerDisabled?: boolean;
    accountId?: string;
  }) {
    logger.info('create round', params);

    const quizTemplate = await this.findQuizById(params.quizTemplateId, {
      accountId: params.accountId,
    });
    if (!quizTemplate) {
      logger.error(
        'No quiz found to create round template!',
        'id=' + params.quizTemplateId
      );
      return;
    }

    const roundTemplate = new RoundTemplate({
      id: randomUUID(),
      quizTemplateId: params.quizTemplateId,
      title: params.title,
      description: params.description ?? '',
      questionOrder: '[]',
      notes: params.notes ?? '',
      jokerDisabled: params.jokerDisabled ?? false,
    });
    await roundTemplate.save();

    const roundOrder = JSON.parse(quizTemplate.roundOrder);
    roundOrder.push(roundTemplate.id);
    quizTemplate.roundOrder = JSON.stringify(roundOrder);
    await quizTemplate.save();

    return roundTemplate;
  }

  async updateRoundTemplate(params: {
    roundTemplateId: string;
    title: string;
    description?: string;
    notes?: string;
    jokerDisabled?: boolean;
    accountId?: string;
  }) {
    const roundTemplate = await this.findRoundById(
      params.roundTemplateId,
      params.accountId
    );
    if (!roundTemplate) {
      return;
    }

    roundTemplate.title = params.title;
    roundTemplate.description = params.description ?? roundTemplate.description;
    roundTemplate.notes = params.notes ?? roundTemplate.notes;
    roundTemplate.jokerDisabled =
      params.jokerDisabled ?? roundTemplate.jokerDisabled ?? false;

    return roundTemplate.save();
  }

  async deleteRoundTemplate(params: { roundId: string; accountId?: string }) {
    const roundTemplate = await this.findRoundById(
      params.roundId,
      params.accountId
    );

    if (!roundTemplate) {
      return;
    }

    const quizTemplate = await this.findQuizById(roundTemplate.quizTemplate.id, {
      accountId: params.accountId,
    });
    if (quizTemplate) {
      const roundOrder: string[] = JSON.parse(quizTemplate.roundOrder);
      const ind = roundOrder.findIndex(id => id === params.roundId);
      if (ind > -1) {
        roundOrder.splice(ind, 1);
      }
      quizTemplate.roundOrder = JSON.stringify(roundOrder);
      await quizTemplate.save();
    }

    await roundTemplate.destroy();
    return roundTemplate;
  }

  async reorderQuestionsInRound(params: {
    id: string;
    newOrder: string[];
    accountId?: string;
  }) {
    const roundTemplate = await this.findRoundById(params.id, params.accountId);

    if (!roundTemplate) {
      return;
    }

    const questionOrder = JSON.parse(roundTemplate.questionOrder);
    for (const id of params.newOrder) {
      if (!questionOrder.includes(id)) {
        throw new InvalidInputError(
          'Cannot reorder questions: Question id is extraneous: ' + id
        );
      }
    }
    for (const id of questionOrder) {
      if (!params.newOrder.includes(id)) {
        throw new InvalidInputError(
          'Cannot reorder questions: Question id was omitted: ' + id
        );
      }
    }

    roundTemplate.questionOrder = JSON.stringify(params.newOrder);
    return roundTemplate.save();
  }

  async createQuestionTemplate(params: {
    roundTemplateId: string;
    text: string;
    answers: string;
    answerType: AnswerBoxType;
    orderMatters?: boolean;
    isBonus?: boolean;
    notes?: string;
    imageLink?: string;
    accountId?: string;
  }) {
    const roundTemplate = await this.findRoundById(
      params.roundTemplateId,
      params.accountId
    );
    if (!roundTemplate) {
      return;
    }

    const questionTemplate = new QuestionTemplate({
      id: randomUUID(),
      roundTemplateId: params.roundTemplateId,
      text: params.text,
      answers: params.answers,
      answerType: params.answerType,
      orderMatters: params.orderMatters ?? false,
      notes: params.notes ?? '',
      isBonus: params.isBonus ?? false,
      imageLink: params.imageLink ?? '',
    });
    await questionTemplate.save();

    const questionOrdering = JSON.parse(roundTemplate.questionOrder);
    questionOrdering.push(questionTemplate.id);
    roundTemplate.questionOrder = JSON.stringify(questionOrdering);
    await roundTemplate.save();

    return questionTemplate;
  }

  async updateQuestionTemplate(params: {
    questionTemplateId: string;
    text: string;
    answers: string;
    answerType?: AnswerBoxType;
    orderMatters?: boolean;
    isBonus?: boolean;
    notes?: string;
    imageLink?: string;
    accountId?: string;
  }) {
    const questionTemplate = await this.findQuestionById(
      params.questionTemplateId,
      params.accountId
    );
    if (!questionTemplate) {
      return;
    }

    questionTemplate.text = params.text ?? questionTemplate.text;
    questionTemplate.answers = params.answers ?? questionTemplate.answers;
    questionTemplate.answerType =
      params.answerType ?? questionTemplate.answerType;
    questionTemplate.orderMatters =
      params.orderMatters ?? questionTemplate.orderMatters;
    questionTemplate.notes = params.notes ?? questionTemplate.notes;
    questionTemplate.isBonus = params.isBonus ?? questionTemplate.isBonus;
    questionTemplate.imageLink = params.imageLink ?? questionTemplate.imageLink;

    return questionTemplate.save();
  }

  async deleteQuestionTemplate(params: {
    questionTemplateId: string;
    accountId?: string;
  }) {
    const questionTemplate = await this.findQuestionById(
      params.questionTemplateId,
      params.accountId
    );

    if (!questionTemplate) {
      logger.error(`No question found to delete:`, params.questionTemplateId);
      return;
    }

    const roundTemplate = await this.findRoundById(
      questionTemplate.roundTemplate.id
    );
    if (roundTemplate) {
      const questionOrder: string[] = JSON.parse(roundTemplate.questionOrder);
      const ind = questionOrder.findIndex(
        id => id === params.questionTemplateId
      );
      if (ind > -1) {
        questionOrder.splice(ind, 1);
      }
      roundTemplate.questionOrder = JSON.stringify(questionOrder);
      await roundTemplate.save();
    }

    await questionTemplate.destroy();
    return questionTemplate;
  }

  async duplicateQuestionTemplate(params: {
    questionTemplateId: string;
    accountId?: string;
  }) {
    const questionTemplate = await this.findQuestionById(
      params.questionTemplateId,
      params.accountId
    );

    if (!questionTemplate) {
      logger.error(
        `No question found to duplicate:`,
        params.questionTemplateId
      );
      return;
    }

    const duplicatedQuestionTemplate = await this.createQuestionTemplate({
      roundTemplateId: questionTemplate.roundTemplate.id,
      text: '(DUPLICATE) ' + questionTemplate.text,
      answers: questionTemplate.answers,
      answerType: questionTemplate.answerType,
      orderMatters: questionTemplate.orderMatters,
      isBonus: questionTemplate.isBonus,
      notes: questionTemplate.notes,
      imageLink: questionTemplate.imageLink,
      accountId: params.accountId,
    });

    return duplicatedQuestionTemplate;
  }

  async exportQuizTemplate(params: {
    quizTemplateId: string;
    format: 'json' | 'html';
    accountId?: string;
  }) {
    const quizTemplate = await this.findQuizById(params.quizTemplateId, {
      accountId: params.accountId,
    });

    if (!quizTemplate) {
      return;
    }

    const getHtmlForQuestion = (args: {
      questionNumber: number;
      questionTemplateResponse: QuestionTemplateResponse;
    }) => {
      const { questionTemplateResponse } = args;
      let questionHtml = this.htmlExportQuestion;
      questionHtml = replaceInTemplate(
        questionHtml,
        'questionNumber',
        args.questionNumber
      );
      questionHtml = replaceInTemplate(
        questionHtml,
        'questionText',
        linkify(questionTemplateResponse.text)
      );
      questionHtml = replaceInTemplate(
        questionHtml,
        'questionImage',
        questionTemplateResponse.imageLink
          ? `<br /><img src="${questionTemplateResponse.imageLink}" alt="imageQuestion" style="max-width:600px" />`
          : ''
      );

      questionHtml = replaceInTemplate(
        questionHtml,
        'questionNotes',
        questionTemplateResponse.notes
          ? `<br /><br />Notes: ${linkify(questionTemplateResponse.notes)}`
          : ''
      );
      questionHtml = replaceInTemplate(
        questionHtml,
        'questionAnswers',
        `${Object.entries(questionTemplateResponse.answers)
          .filter(([key]) => key.includes('answer'))
          .map(([, value]) => value)
          .join(', ')}`
      );

      const numAnswers = getNumAnswers(questionTemplateResponse.answerType);
      const numRadios = getNumRadioBoxes(questionTemplateResponse.answerType);
      let htmlInputs = '';
      if (numRadios > 0) {
        htmlInputs += `<span>${Object.entries(questionTemplateResponse.answers)
          .filter(([key]) => key.includes('radio'))
          .map(([, value]) => value)
          .join(', ')}</span>`;
        htmlInputs += `<br /><input type="text" style="margin: 2px 0px" />`;
      } else {
        const showInputLabels = numAnswers >= 2;
        for (let k = 0; k < numAnswers; k++) {
          const label = showInputLabels
            ? `<span style="display:inline-block; min-width:1.5em">${k + 1}.</span> `
            : '';
          htmlInputs += `<br />${label}<input type="text" style="margin: 2px 0px" />`;
        }
      }
      questionHtml = replaceInTemplate(
        questionHtml,
        'questionInputs',
        htmlInputs
      );
      return questionHtml;
    };

    const getHtmlForRound = (args: {
      roundNumber: number;
      roundTemplate: RoundTemplate;
    }) => {
      const { roundTemplate } = args;

      let roundHtml = this.htmlExportRound;
      roundHtml = replaceInTemplate(roundHtml, 'roundNumber', args.roundNumber);
      roundHtml = replaceInTemplate(
        roundHtml,
        'roundTitle',
        roundTemplate.title
      );
      roundHtml = replaceInTemplate(
        roundHtml,
        'roundDescription',
        linkify(roundTemplate.description)
      );
      roundHtml = replaceInTemplate(
        roundHtml,
        'roundNotes',
        linkify(roundTemplate.notes ?? '')
      );

      const questionOrder = JSON.parse(roundTemplate.questionOrder);
      let questionsHtml = '';
      for (let j = 0; j < questionOrder.length; j++) {
        const questionTemplateResponse = roundTemplate.questions
          .find(q => q.id === questionOrder[j])
          ?.getResponseJson();

        if (!questionTemplateResponse) {
          throw new Error('Question not found: ' + questionOrder[j]);
        }

        questionsHtml += getHtmlForQuestion({
          questionTemplateResponse,
          questionNumber: j + 1,
        });
      }

      roundHtml = replaceInTemplate(roundHtml, 'roundQuestions', questionsHtml);

      return roundHtml;
    };

    if (params.format === 'html') {
      let htmlInner = '';
      const roundOrder = JSON.parse(quizTemplate.roundOrder);
      for (let i = 0; i < roundOrder.length; i++) {
        const roundId = roundOrder[i];
        const roundTemplate = await this.findRoundById(
          roundId,
          params.accountId
        );

        if (!roundTemplate) {
          throw new Error(`Round not found roundId='${roundId}'`);
        }

        htmlInner += getHtmlForRound({
          roundNumber: i + 1,
          roundTemplate,
        });
      }

      const html = `<html><head></head><body><h1>Quiz: ${quizTemplate.name}</h1><br />${htmlInner}${this.htmlExportFooter}</body></html>`;

      return html;
    } else if (params.format === 'json') {
      const quizJson = quizTemplate.getResponseJson();
      quizJson.rounds = [];

      for (const roundId of JSON.parse(quizTemplate.roundOrder)) {
        const roundTemplate = await this.findRoundById(
          roundId,
          params.accountId
        );
        const json = roundTemplate?.getResponseJson();
        if (json) {
          delete (json as any).quizTemplate;
          quizJson.rounds.push(json);
        }
      }
      return JSON.stringify(quizJson);
    } else {
      throw new Error('Not implemented');
    }
  }
}
