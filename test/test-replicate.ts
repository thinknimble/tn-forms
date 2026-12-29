import * as assert from 'assert'

import { Form, FormArray, FormField } from '../src/forms'
import { IFormArray, IFormField, IFormLevelValidator } from '../src/interfaces'
import {
  DynamicMinDateValidator,
  FormLevelValidator,
  MinLengthValidator,
  MustMatchValidator,
} from '../src/validators'

/**
 * `replicate()` only carries over the form level validators that ship with the library, and only
 * when the instance is exactly one of those classes. Everything else keeps the behaviour it had
 * before, which is to be left out of the replicated form.
 */
describe('replicate() and the validators added to an instance', () => {
  type IMatchForm = {
    password: IFormField
    confirmPassword: IFormField
  }
  class MatchForm extends Form<IMatchForm> {
    static password = new FormField()
    static confirmPassword = new FormField()
  }
  type TMatchForm = MatchForm & IMatchForm

  type IStaticMatchForm = {
    usersName: IFormField
    confirmName: IFormField
  }
  class StaticMatchForm extends Form<IStaticMatchForm> {
    static usersName = new FormField()
    static confirmName = new FormField()
    static dynamicFormValidators = {
      confirmName: [new MustMatchValidator({ matcher: 'usersName' })],
    }
  }
  type TStaticMatchForm = StaticMatchForm & IStaticMatchForm

  class GroupForm extends Form<IMatchForm> {
    static password = new FormField()
    static confirmPassword = new FormField()
  }
  type IHolderForm = {
    rows: IFormArray<IMatchForm>
  }
  class HolderForm extends Form<IHolderForm> {
    static rows = new FormArray<IMatchForm>({ name: 'rows', groups: [new GroupForm()] })
  }

  const newMatchForm = () => new MatchForm() as TMatchForm

  /**
   * Asserts the contract shared by every validator that must NOT be carried over: no throw, the
   * replicated field keeps no validator and stays valid, and the original form keeps validating
   * against its own matching field - which is what proves the instance was not re-pointed at the
   * replicated form.
   */
  const assertLeftOut = (validator: IFormLevelValidator | any) => {
    const form = newMatchForm()
    form.addFormLevelValidator('confirmPassword', validator)
    form.password.value = 'original'
    form.confirmPassword.value = 'original'
    assert.equal(form.confirmPassword.isValid, true)

    let replicated: any = undefined
    assert.doesNotThrow(() => {
      replicated = form.replicate()
    })
    const copy = replicated as TMatchForm

    // the replicated form is given its own values, so that a validator that was re-pointed at it
    // would make the original form invalid below
    copy.password.value = 'replicated'
    copy.confirmPassword.value = 'replicated'

    // left out, exactly as before this change
    assert.equal(copy.field['confirmPassword'].validators.length, 0)
    // and it is not left permanently invalid
    assert.equal(copy.confirmPassword.isValid, true)
    assert.doesNotThrow(() => copy.validate())
    assert.equal(copy.field['confirmPassword'].errors.length, 0)

    // the original form is untouched: same instance, still bound to its own matching field
    assert.equal(form.field['confirmPassword'].validators.length, 1)
    assert.equal(form.field['confirmPassword'].validators[0], validator)
    assert.equal(form.confirmPassword.isValid, true)
    form.confirmPassword.value = 'changed'
    assert.equal(form.confirmPassword.isValid, false)
  }

  describe('built in form level validators', () => {
    it('rejects and accepts values on the replicated form', () => {
      const form = newMatchForm()
      form.addFormLevelValidator(
        'confirmPassword',
        new MustMatchValidator({ matcher: 'password' }),
      )
      const replicated = form.replicate() as TMatchForm

      assert.equal(replicated.field['confirmPassword'].validators.length, 1)
      // the replicated form got a copy, not the instance the original form still uses
      assert.notEqual(
        replicated.field['confirmPassword'].validators[0],
        form.field['confirmPassword'].validators[0],
      )

      replicated.password.value = 'secret'
      replicated.confirmPassword.value = 'secret'
      assert.equal(replicated.confirmPassword.isValid, true)
      replicated.confirmPassword.value = 'other'
      assert.equal(replicated.confirmPassword.isValid, false)
      replicated.validate()
      assert.equal(replicated.field['confirmPassword'].errors.length, 1)
      assert.equal(replicated.field['confirmPassword'].errors[0]?.code, 'mustMatch')
    })

    it('keeps the original form bound to its own matching field', () => {
      const form = newMatchForm()
      const validator = new MustMatchValidator({ matcher: 'password' })
      form.addFormLevelValidator('confirmPassword', validator)
      form.password.value = 'original'
      form.confirmPassword.value = 'original'

      const replicated = form.replicate() as TMatchForm
      replicated.password.value = 'replicated'
      replicated.confirmPassword.value = 'replicated'
      assert.equal(replicated.confirmPassword.isValid, true)

      // replicating must not re-point the validator the original form validates with
      assert.equal(form.field['confirmPassword'].validators[0], validator)
      assert.equal(validator.matchingVal, 'original')
      assert.equal(form.confirmPassword.isValid, true)
      form.confirmPassword.value = 'changed'
      assert.equal(form.confirmPassword.isValid, false)
      // and that change does not leak into the replicated form
      assert.equal(replicated.confirmPassword.isValid, true)
      replicated.confirmPassword.value = 'nope'
      assert.equal(replicated.confirmPassword.isValid, false)
    })

    it('carries over DynamicMinDateValidator as well', () => {
      const form = newMatchForm()
      form.addFormLevelValidator(
        'confirmPassword',
        new DynamicMinDateValidator({ matcher: 'password' }),
      )
      form.password.value = new Date('2020-01-01').toISOString()
      form.confirmPassword.value = new Date('2021-01-01').toISOString()

      const replicated = form.replicate() as TMatchForm
      assert.equal(replicated.field['confirmPassword'].validators.length, 1)
      replicated.password.value = new Date('2020-01-01').toISOString()
      replicated.confirmPassword.value = new Date('2021-01-01').toISOString()
      assert.equal(replicated.confirmPassword.isValid, true)
      replicated.confirmPassword.value = new Date('2019-01-01').toISOString()
      assert.equal(replicated.confirmPassword.isValid, false)
      // the original form keeps validating against its own date
      assert.equal(form.confirmPassword.isValid, true)
    })

    it('does not duplicate a validator declared through dynamicFormValidators', () => {
      const form = new StaticMatchForm() as TStaticMatchForm
      form.addFormLevelValidator('confirmName', new MustMatchValidator({ matcher: 'usersName' }))
      assert.equal(form.field['confirmName'].validators.length, 2)

      const replicated = form.replicate() as TStaticMatchForm
      const original = form.field['confirmName'].validators
      const copies = replicated.field['confirmName'].validators
      assert.equal(copies.length, 2)
      // exactly one instance is shared with the original form: the static one
      assert.equal(
        copies.filter((validator) => original.includes(validator)).length,
        1,
      )
    })

    it('survives a second replicate()', () => {
      const form = newMatchForm()
      form.addFormLevelValidator(
        'confirmPassword',
        new MustMatchValidator({ matcher: 'password' }),
      )
      form.password.value = 'a'
      form.confirmPassword.value = 'a'

      const replicated = form.replicate().replicate() as TMatchForm
      assert.equal(replicated.field['confirmPassword'].validators.length, 1)
      replicated.password.value = 'b'
      replicated.confirmPassword.value = 'b'
      assert.equal(replicated.confirmPassword.isValid, true)
      replicated.confirmPassword.value = 'c'
      assert.equal(replicated.confirmPassword.isValid, false)
    })

    it('leaves out a built in instance that was decorated with extra state', () => {
      const validator = new MustMatchValidator({ matcher: 'password' })
      ;(validator as any).extra = new Map()
      assertLeftOut(validator)
    })
  })

  describe('validators that must not be carried over', () => {
    it('a plain custom class', () => {
      class PlainCustomValidator extends FormLevelValidator {
        call(value: any) {
          if (this.matchingVal !== value) {
            throw new Error(JSON.stringify({ code: this.code, message: this.message }))
          }
        }
      }
      assertLeftOut(new PlainCustomValidator({ matcher: 'password' }))
    })

    it('a custom class keeping its state in an ECMAScript private field', () => {
      class PrivateFieldValidator extends FormLevelValidator {
        #bound: any = null
        setMatchingField(form: any) {
          super.setMatchingField(form)
          this.#bound = form
        }
        call(value: any) {
          if (!this.#bound || this.#bound.field['password'].value !== value) {
            throw new Error(JSON.stringify({ code: this.code, message: this.message }))
          }
        }
      }
      assertLeftOut(new PrivateFieldValidator({ matcher: 'password' }))
    })

    it('a custom class keeping its state in a WeakMap', () => {
      const store = new WeakMap<object, any>()
      class WeakMapValidator extends FormLevelValidator {
        setMatchingField(form: any) {
          super.setMatchingField(form)
          store.set(this, form)
        }
        call(value: any) {
          const bound = store.get(this)
          if (!bound || bound.field['password'].value !== value) {
            throw new Error(JSON.stringify({ code: this.code, message: this.message }))
          }
        }
      }
      assertLeftOut(new WeakMapValidator({ matcher: 'password' }))
    })

    it('an object literal whose closure captures the form it is bound to', () => {
      let bound: any = null
      const validator = {
        message: 'Value must match',
        code: 'mustMatch',
        isRequired: true,
        get enableValidate() {
          return true
        },
        setMatchingField(form: any) {
          bound = form
        },
        call(value: any) {
          if (!bound || bound.field['password'].value !== value) {
            throw new Error(JSON.stringify({ code: 'mustMatch', message: 'Value must match' }))
          }
        },
      }
      assertLeftOut(validator)
    })

    it('a custom class owning a Map', () => {
      class OwnMapValidator extends FormLevelValidator {
        seen = new Map<string, number>()
        call(value: any) {
          this.seen.set('calls', (this.seen.get('calls') ?? 0) + 1)
          if (this.matchingVal !== value) {
            throw new Error(JSON.stringify({ code: this.code, message: this.message }))
          }
        }
      }
      const validator = new OwnMapValidator({ matcher: 'password' })
      assertLeftOut(validator)
      // the state of the original validator is not shared with anything
      assert.equal(validator.seen.size, 1)
    })

    it('a custom class owning a function', () => {
      class OwnFunctionValidator extends FormLevelValidator {
        hook = () => 1
        call(value: any) {
          this.hook()
          if (this.matchingVal !== value) {
            throw new Error(JSON.stringify({ code: this.code, message: this.message }))
          }
        }
      }
      assertLeftOut(new OwnFunctionValidator({ matcher: 'password' }))
    })

    it('a class that inherits from a built in validator', () => {
      class SubclassOfMustMatch extends MustMatchValidator {
        #secret = 1
        call(value: any) {
          if (this.#secret !== 1) throw new Error('unreachable')
          super.call(value)
        }
      }
      assertLeftOut(new SubclassOfMustMatch({ matcher: 'password' }))
    })
  })

  describe('behaviour that is left exactly as it was', () => {
    it('leaves field level validators out of the replicated form', () => {
      const form = newMatchForm()
      const fn = function (value: any) {
        if (value !== 'ok') {
          throw new Error(JSON.stringify({ code: 'fn', message: 'nope' }))
        }
      }
      form.addValidator('password', fn as any)
      form.addValidator('password', new MinLengthValidator({ minLength: 5 }))
      assert.equal(form.field['password'].validators.length, 2)

      const replicated = form.replicate() as TMatchForm
      assert.equal(replicated.field['password'].validators.length, 0)
      replicated.password.value = 'no'
      assert.equal(replicated.password.isValid, true)
    })

    it('leaves the validators of a form array group out of the replicated form', () => {
      const form = new HolderForm() as HolderForm & IHolderForm
      const group = form.rows.groups[0] as GroupForm & IMatchForm
      group.addFormLevelValidator(
        'confirmPassword',
        new MustMatchValidator({ matcher: 'password' }),
      )
      group.password.value = 'a'
      group.confirmPassword.value = 'a'

      const replicated = form.replicate() as HolderForm & IHolderForm
      const replicatedGroup = replicated.rows.groups[0] as GroupForm & IMatchForm
      assert.equal(replicatedGroup.field['confirmPassword'].validators.length, 0)
      // the original group keeps its own validator
      assert.equal(group.confirmPassword.isValid, true)
      group.confirmPassword.value = 'b'
      assert.equal(group.confirmPassword.isValid, false)
    })

    it('does not throw when a group of a form array is not a Form', () => {
      const form = new HolderForm() as HolderForm & IHolderForm
      form.rows.groups = [{ value: { password: 'a', confirmPassword: 'a' } } as any]
      assert.doesNotThrow(() => {
        form.replicate()
      })
    })
  })
})
