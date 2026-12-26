'use strict';
const {DynamoDBClient} = require('@aws-sdk/client-dynamodb');
const {SESv2Client,SendEmailCommand} = require('@aws-sdk/client-sesv2');
const {SSMClient,GetParameterCommand} = require('@aws-sdk/client-ssm');
const {signup, reply} = require('./signup.cjs');
const {webhook, drain} = require('./mailtrap.cjs');
const {store} = require('./store.cjs');
const {reconcile} = require('./worker.cjs');
const env = process.env;
const db = new DynamoDBClient({maxAttempts:2});
const data = store(db, env.SUBSCRIBERS);
const ses = new SESv2Client({maxAttempts:1});
const ssm = new SSMClient({});
async function secret(name) {
  const result = await ssm.send(new GetParameterCommand({Name:'/prop-dragon/newsletter/'+name,WithDecryption:true}));
  return result.Parameter.Value;
}
async function send(email, subject, text, html) {
  const sent = await ses.send(new SendEmailCommand({
    FromEmailAddress:'Prop Dragon Weekly <'+env.SENDER+'>',ReplyToAddresses:['support@aethercode.com'],
    Destination:{ToAddresses:[email]},
    Content:{Simple:{Subject:{Data:subject,Charset:'UTF-8'},Body:{Text:{Data:text,Charset:'UTF-8'},Html:{Data:html,Charset:'UTF-8'}}}}
  }));
  if (!sent.MessageId) throw Error('Delivery uncertain');
}
const service = signup(data, send, env.OPEN === 'yes');
exports.publicApi = async event => {
  try { return await service.handle(event); }
  catch { console.warn('Signup failed'); return reply(503); }
};
exports.events = async event => {
  if (env.SYNC!=='yes') return reply(503);
  try { return await webhook(data,event,await secret('signature')); }
  catch { console.warn('Campaign event processing failed'); return reply(503); }
};
exports.worker = async () => {
  try {
    await reconcile(db,data,env.MEMBERS,Number(env.START),service.challenge);
    if (env.SYNC==='yes') return await drain(db,data,JSON.parse(await secret('mailtrap')));
    return {sync:'paused'};
  } catch { throw Error('Newsletter reconciliation failed'); }
};
