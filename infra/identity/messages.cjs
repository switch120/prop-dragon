'use strict';
// Managed login stays in Cognito. A pure CustomMessage trigger formats the
// provider placeholder and has no IAM permissions, logs or network calls.
const {readFileSync} = require('node:fs');
const source = readFileSync(require.resolve('../email/messages.cjs'),'utf8');
const arn = {'Fn::GetAtt':['Formatter','Arn']};
const template = {
  AWSTemplateFormatVersion:'2010-09-09',
  Parameters:{Pool:{Type:'String',AllowedPattern:'us-east-1_[A-Za-z0-9]+'}},
  Resources:{
    Execution:{Type:'AWS::IAM::Role',Properties:{
      AssumeRolePolicyDocument:{Version:'2012-10-17',Statement:[{Effect:'Allow',
        Principal:{Service:'lambda.amazonaws.com'},Action:'sts:AssumeRole'}]}
    }},
    Formatter:{Type:'AWS::Lambda::Function',Properties:{
      Runtime:'nodejs22.x',Architectures:['arm64'],Timeout:3,MemorySize:128,
      Role:{'Fn::GetAtt':['Execution','Arn']},Handler:'index.handler',Code:{ZipFile:source}
    }},
    Invoke:{Type:'AWS::Lambda::Permission',Properties:{
      FunctionName:arn,Action:'lambda:InvokeFunction',Principal:'cognito-idp.amazonaws.com',
      SourceAccount:{Ref:'AWS::AccountId'},
      SourceArn:{'Fn::Sub':'arn:aws:cognito-idp:us-east-1:${AWS::AccountId}:userpool/${Pool}'}
    }}
  },
  Outputs:{Trigger:{Value:arn}}
};
if (require.main===module) console.log(JSON.stringify(template));
module.exports=template;
