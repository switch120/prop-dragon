import copy
import unittest
from unittest.mock import patch

import provision as p
from email_brand import message_update


@patch.object(p, 'ACCOUNT', '123456789012')
class EmailBrand(unittest.TestCase):
    def setUp(self):
        self.info = dict(Id='us-east-1_test', Name=p.NAME, Domain=p.DOMAIN, CustomDomain='login.propdragon.app',
                         Arn='arn:aws:cognito-idp:us-east-1:123456789012:userpool/us-east-1_test',
                         LambdaConfig=dict(PreTokenGeneration='token',
                                           PreTokenGenerationConfig=dict(LambdaArn='token', LambdaVersion='V1_0')),
                         UserPoolTags=p.TAGS, UserPoolTier='ESSENTIALS', MfaConfiguration='OFF',
                         AdminCreateUserConfig=dict(AllowAdminCreateUserOnly=True), DeletionProtection='ACTIVE',
                         EmailConfiguration=dict(EmailSendingAccount='DEVELOPER', From='unchanged'),
                         Policies=dict(SignInPolicy=dict(AllowedFirstAuthFactors=['PASSWORD', 'EMAIL_OTP'])),
                         AcrConfiguration=dict(Level1=dict(AcrValue='urn:cognito:loa:1')),
                         VerificationMessageTemplate=dict(DefaultEmailOption='CONFIRM_WITH_CODE',
                                                          EmailMessage='Code {####}'),
                         EmailVerificationMessage='Code {####}')
        self.trigger = 'arn:aws:lambda:us-east-1:123456789012:function:prop-dragon-identity-mail-Formatter-abc'

    def test_only_template_and_message_hook_change(self):
        before = copy.deepcopy(self.info)
        result = message_update(self.info, self.trigger)
        self.assertEqual(before, self.info)
        for k in ['UserPoolTags', 'Policies', 'EmailConfiguration', 'AdminCreateUserConfig', 'AcrConfiguration',
                  'UserPoolTier', 'MfaConfiguration', 'DeletionProtection']:
            self.assertEqual(result[k], before[k])
        self.assertEqual(result['LambdaConfig'], dict(CustomMessage=self.trigger,
                         PreTokenGenerationConfig=before['LambdaConfig']['PreTokenGenerationConfig']))
        self.assertEqual(result['VerificationMessageTemplate']['EmailMessage'].count('{####}'), 1)
        self.assertNotIn('EmailVerificationMessage', result)

    def test_refuses_drift(self):
        for change in [dict(LambdaConfig={'CustomMessage':'other'}), dict(ExtraConfig=True),
                       dict(EmailVerificationMessage='different'), dict(MfaConfiguration='ON'),
                       dict(AdminCreateUserConfig={'AllowAdminCreateUserOnly':False})]:
            with self.assertRaises(p.SetupError):
                message_update({**self.info, **change}, self.trigger)
        with self.assertRaises(p.SetupError):
            message_update(self.info, self.trigger.replace('123456789012', '999999999999'))
